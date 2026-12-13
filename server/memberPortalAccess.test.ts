import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { getDb } from "./db";
import { issueMemberToken, MEMBER_COOKIE } from "./studentIdentity";
import { studentAuthRouter } from "./studentAuthRouter";
import type { TrpcContext } from "./_core/context";

vi.mock("./db", () => ({ getDb: vi.fn() }));

const student = {
  id: 3,
  organizationId: 9,
  school: "Test school",
  firstName: "Ada",
  lastName: "Lee",
  phone: null,
  email: "ada@example.test",
  accountEmail: "ada@example.test",
  status: "Active",
  program: "Karate",
  beltRank: "White",
  accountId: 19,
  passwordHash: "test-only-fixture",
  isActive: 1,
};

function caller(cookie = "", person = student) {
  const setHeader = vi.fn(),
    clearCookie = vi.fn();
  const find = { from: vi.fn(), innerJoin: vi.fn(), leftJoin: vi.fn(), where: vi.fn(), limit: vi.fn() };
  for (const key of ["from", "innerJoin", "leftJoin", "where"] as const) find[key].mockReturnValue(find);
  find.limit.mockResolvedValue([person]);
  const db = { select: vi.fn(() => find) };
  vi.mocked(getDb).mockResolvedValue(db as any);
  const ctx = {
    req: { headers: { cookie }, protocol: "https", ip: "192.0.2.1" },
    res: { setHeader, clearCookie },
    user: null,
    currentOrganizationId: null,
    db: null,
    locationSlug: null,
  } as unknown as TrpcContext;
  return { api: studentAuthRouter.createCaller(ctx), db, setHeader, clearCookie };
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("MEMBER_SESSION_SECRET", "private-unit-test-key-for-members");
});
afterEach(() => vi.unstubAllEnvs());
describe("member portal access policy", () => {
  it("treats an absent member cookie as a guest and does not look up records", async () => {
    const { api } = caller();
    expect(await api.me()).toBeNull();
    await expect(api.bookingCatalog()).rejects.toMatchObject({code:"UNAUTHORIZED"});
    await expect(api.changeBooking({classId:1,action:"book"})).rejects.toMatchObject({code:"UNAUTHORIZED"});
    await expect(api.getMessages({ studentId: student.id })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(getDb).not.toHaveBeenCalled();
  });
  it("returns the verified member profile only, without any credentials", async () => {
    const { api, setHeader } = caller(MEMBER_COOKIE + "=" + issueMemberToken(student, "session"));
    const profile = await api.me();
    expect(profile).toMatchObject({ id: student.id, school: student.school });
    expect(profile).not.toHaveProperty("passwordHash");
    expect(profile).not.toHaveProperty("accountId");
    expect(setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store");
  });
  it("rejects a mismatched member identifier before any ledger query or mutation", async () => {
    const { api, db } = caller(MEMBER_COOKIE + "=" + issueMemberToken(student, "session"));
    await expect(api.getTuition({ studentId: 5 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(api.markAsRead({ studentId: 5, messageId: 2 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.select).toHaveBeenCalledTimes(2);
  });
  it("rechecks active school binding when a session is restored", async () => {
    const { api } = caller(MEMBER_COOKIE + "=" + issueMemberToken(student, "session"), {
      ...student,
      organizationId: 11,
    });
    expect(await api.me()).toBeNull();
    await expect(api.getDashboardData({ studentId: student.id })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
  it("disallows staff-only enrollment operations from a member session", async () => {
    const { api } = caller(MEMBER_COOKIE + "=" + issueMemberToken(student, "session"));
    await expect(api.enrollInClass({ studentId: student.id, classId: 5 })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(getDb).not.toHaveBeenCalled();
  });
  it("clears only the portal session cookie on sign-out", async () => {
    const { api, clearCookie } = caller();
    await api.logout();
    expect(clearCookie).toHaveBeenCalledWith(
      MEMBER_COOKIE,
      expect.objectContaining({ httpOnly: true, secure: true, sameSite: "lax", path: "/" })
    );
  });
});

describe("staff roster integration", () => {
  function staffCaller({ enrolled = false, capacity = 3, status = "Active" } = {}) {
    const responses = [
      [{ role: "owner" }],
      [{ id: 7, isActive: 1, capacity }],
      [{ id: 3, status }],
      enrolled ? [{ id: 57 }] : [],
      [{ count: 1 }],
      [{ count: enrolled ? 0 : 2 }],
      [], // Member booking is disabled unless the school opts in.
    ];
    const writes: { table: unknown; values: unknown }[] = [];
    const tx = {
      select() {
        // The first three queries use row locks; subsequent reads use a consistent snapshot.
        const rows = responses.shift();
        return {
          from: () => ({
            where: () =>
              Object.assign(Promise.resolve(rows), {
                limit: () => Object.assign(Promise.resolve(rows), { for: () => Promise.resolve(rows) }),
              }),
          }),
        };
      },
      insert: (table: unknown) => ({ values: (values: unknown) => writes.push({ table, values }) }),
      update: (table: unknown) => ({
        set: (values: unknown) => ({ where: () => writes.push({ table, values }) }),
      }),
      delete: (table: unknown) => ({ where: () => writes.push({ table, values: null }) }),
    };
    const transaction = vi.fn((f: (db: typeof tx) => unknown) => f(tx));
    vi.mocked(getDb).mockResolvedValue({ transaction } as any);
    const ctx = { user: { id: 18 }, organizationRole: "owner", currentOrganizationId: 9 } as TrpcContext;
    return { api: studentAuthRouter.createCaller(ctx), writes, transaction };
  }
  it("enrolls without automatic SMS, removes the queue entry and updates the roster count", async () => {
    const { classEnrollments, classes } = await import("../drizzle/schema");
    const { waitQueue } = await import("./waitQueue");
    const { api, writes, transaction } = staffCaller();
    await api.enrollInClass({ studentId: 3, classId: 7 });
    expect(transaction).toHaveBeenCalledOnce();
    expect(writes).toEqual([
      {
        table: classEnrollments,
        values: { studentId: 3, classId: 7, smsRemindersEnabled: 0, status: "active" },
      },
      { table: waitQueue, values: null },
      { table: classes, values: { enrolled: 2 } },
    ]);
  });
  it("cancels reminders and recounts the class after removal", async () => {
    const { api, writes } = staffCaller({ enrolled: true });
    await api.unenrollFromClass({ studentId: 3, classId: 7 });
    expect(writes.map(w => w.values)).toEqual([
      { status: "cancelled", smsRemindersEnabled: 0 },
      { enrolled: 0 },
    ]);
  });
  it.each([{ enrolled: true }, { capacity: 1 }, { status: "Inactive" }])(
    "prevents an invalid enrollment before any write: %o",
    async input => {
      const { api, writes } = staffCaller(input);
      await expect(api.enrollInClass({ studentId: 3, classId: 7 })).rejects.toMatchObject({
        code: "CONFLICT",
      });
      expect(writes).toHaveLength(0);
    }
  );
});
