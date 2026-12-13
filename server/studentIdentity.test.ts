import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import {
  hasAccess,
  issueMemberToken,
  matchesMemberToken,
  readMemberToken,
  SESSION_TTL_SECONDS,
  LINK_TTL_SECONDS,
  type MemberBinding,
} from "./studentIdentity";
import {
  calendarEntry,
  clock,
  localDate,
  nextMeeting,
  schoolDays,
  type Timetable,
} from "../client/src/components/member/schedule";

const identity: MemberBinding = {
  id: 12,
  organizationId: 45,
  accountId: 4,
  accountEmail: "student@example.test",
  email: "student@example.test",
  passwordHash: "fixture",
  isActive: 1,
};
beforeEach(() => vi.stubEnv("MEMBER_SESSION_SECRET", "only-for-the-unit-test-fixture-123456789"));
afterEach(() => vi.unstubAllEnvs());
describe("member identity", () => {
  it("uses the signed member, and only for the intended purpose", () => {
    const cookie = issueMemberToken(identity, "session");
    expect(matchesMemberToken(identity, cookie, "session")).toBe(true);
    expect(readMemberToken(cookie, "setup")).toBeNull();
    expect(readMemberToken(undefined, "session")).toBeNull();
    expect(readMemberToken("invalid", "session")).toBeNull();
    expect(cookie).not.toContain("fixture");
    expect(cookie).not.toContain("example.test");
  });
  it("limits session and setup lifetimes", () => {
    for (const [purpose, ttl] of [
      ["session", SESSION_TTL_SECONDS],
      ["setup", LINK_TTL_SECONDS],
    ] as const) {
      const value = issueMemberToken(identity, purpose, 100000);
      expect(matchesMemberToken(identity, value, purpose, 100000 + ttl * 1000 - 1)).toBe(true);
      expect(matchesMemberToken(identity, value, purpose, 100000 + ttl * 1000)).toBe(false);
    }
  });
  it("invalidates an old identity when account, address, school, or password changes", () => {
    const value = issueMemberToken(identity, "session");
    for (const change of [
      { accountId: 8 },
      { organizationId: 13 },
      { passwordHash: "new" },
      { isActive: 0 },
      { id: 77 },
      { accountEmail: "other@example.test" },
    ]) {
      expect(matchesMemberToken({ ...identity, ...change }, value, "session")).toBe(false);
    }
  });
  it("does not issue a member session for an unactivated, unlinked or disabled student", () => {
    const incomplete = {
      ...identity,
      accountId: null,
      accountEmail: null,
      passwordHash: null,
      isActive: null,
    };
    expect(hasAccess(incomplete, "setup")).toBe(true);
    expect(hasAccess(incomplete, "session")).toBe(false);
    const link = issueMemberToken(incomplete, "setup");
    expect(matchesMemberToken(identity, link, "setup")).toBe(false);
    expect(hasAccess({ ...identity, organizationId: null })).toBe(false);
    expect(hasAccess({ ...identity, isActive: 0 }, "setup")).toBe(false);
    expect(hasAccess({ ...identity, email: "other@example.test" }, "setup")).toBe(false);
    expect(hasAccess({ ...identity, email: "other@example.test" }, "session")).toBe(false);
  });
  it("cannot sign sessions with a missing signing configuration", () => {
    vi.stubEnv("JWT_SECRET", "");
    vi.stubEnv("MEMBER_SESSION_SECRET", "");
    expect(() => issueMemberToken(identity, "session")).toThrow();
  });
});

const lesson: Timetable = {
  id: 4,
  name: "Forms, conditioning",
  dayOfWeek: '["Tuesday","Thursday"]',
  time: "5:00 PM",
  startTime: null,
  endTime: null,
  startDate: null,
  endDate: null,
  duration: 45,
  recurringPattern: "weekly",
};
describe("member calendar", () => {
  it("includes today before a session starts and skips it afterwards", () => {
    expect(schoolDays(lesson.dayOfWeek)).toEqual([2, 4]);
    expect(nextMeeting(lesson, new Date(2026, 11, 15, 16, 55))).toEqual(new Date(2026, 11, 15, 17));
    expect(nextMeeting(lesson, new Date(2026, 11, 15, 17, 20))).toEqual(new Date(2026, 11, 17, 17));
    expect(clock("12:00am")).toEqual({ hours: 0, minutes: 0 });
    expect(clock("18:45")).toEqual({ hours: 18, minutes: 45 });
  });
  it("honors start/end dates and never invents a missing pattern", () => {
    const now = new Date(2026, 11, 15, 16);
    expect(nextMeeting({ ...lesson, endDate: "2026-12-14" }, now)).toBeNull();
    expect(nextMeeting({ ...lesson, recurringPattern: "one_time", startDate: "2027-01-06" }, now)).toEqual(
      new Date(2027, 0, 6, 17)
    );
    expect(nextMeeting({ ...lesson, recurringPattern: "biweekly" }, now)).toBeNull();
    expect(localDate("2026-12-14")).toEqual(new Date(2026, 11, 14));
  });
  it("exports exactly one local class, escaping iCalendar text and using duration", () => {
    const event = calendarEntry(lesson, new Date(2026, 11, 15, 17));
    expect(event).toContain("DTSTART:20261215T170000");
    expect(event).toContain("DTEND:20261215T174500");
    expect(event).toContain("Forms\\, conditioning");
    expect(event).not.toContain("RRULE");
  });
});
