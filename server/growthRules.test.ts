import { describe, it, expect, vi, beforeEach } from "vitest";
import { audienceStamp, campaignFields, introFields, sequenceSteps, taskRows } from "./growthRules";
import { campaignsRouter } from "./campaignsRouter";
import { conversationsRouter } from "./conversationsRouter";
import { publicLeadRouter } from "./publicLeadRouter";
import { receiveInquiry, handleLeadWebhook, webhookRouter } from "./webhookRouter";
import { getDb } from "./db";
vi.mock("./db", () => ({ getDb: vi.fn() }));

const context = {
  user: { id: 3, name: "Coach" },
  currentOrganizationId: 42,
  req: { ip: "local-test" },
  organizationRole: "owner",
} as any;
function dbFixture(...batches: unknown[][]) {
  const expectRows = () => Promise.resolve(batches.shift() || []);
  const statement: any = {};
  for (const k of ["from", "where", "orderBy", "innerJoin", "leftJoin", "limit", "set"])
    statement[k] = vi.fn(() => statement);
  statement.then = (done: (arg: unknown) => unknown) => expectRows().then(done);
  const inserted: unknown[] = [];
  const db: any = {
    select: vi.fn(() => statement),
    selectDistinct: vi.fn(() => statement),
    update: vi.fn(() => statement),
    insert: vi.fn(() => ({
      values: (data: unknown) => {
        inserted.push(data);
        return [{ insertId: 50 }];
      },
    })),
    transaction: vi.fn((fn: any) => fn(db)),
  };
  vi.mocked(getDb).mockResolvedValue(db);
  return { db, inserted };
}
beforeEach(() => {
  vi.resetAllMocks();
});
describe("School communications", () => {
  const campaign = {
    id: 11,
    revision: 2,
    name: "Trial",
    audience: "students",
    channel: "portal",
    subject: "Trial update",
    message: "Practice tomorrow",
    state: "draft",
  };
  it("requires a school and valid contact details", () => {
    const fields = { firstName: "Alex", lastName: "Example", email: "alex@example.org", org: 9 };
    expect(introFields.safeParse(fields).success).toBe(true);
    for (const change of [
      { org: undefined },
      { email: undefined },
      { phone: "123" },
      { website: "spam" },
      { org: -1 },
      { email: "bad" },
    ])
      expect(introFields.safeParse({ ...fields, ...change }).success).toBe(false);
  });
  it("rejects an ambiguous kiosk and never inserts an inquiry", async () => {
    const { db } = dbFixture([
      { org: 1, location: 2, active: 1 },
      { org: 1, location: 3, active: 1 },
    ]);
    await expect(publicLeadRouter.createCaller(context).getSchool({ slug: "studio" })).rejects.toThrow(
      /confirm this school/
    );
    expect(db.insert).not.toHaveBeenCalled();
  });
  it("rejects disabled kiosks or mismatched requested locations", async () => {
    for (const candidate of [
      { org: 1, location: 2, active: 0 },
      { org: 1, location: 3, active: 1 },
    ]) {
      dbFixture([candidate]);
      await expect(publicLeadRouter.createCaller(context).getSchool({ slug: "studio", location: 2 })).rejects.toThrow(
        /confirm this school/
      );
    }
  });
  it("does not fabricate a nonexistent member or fall back to Kai threads", async () => {
    const { db } = dbFixture([{ role: "owner" }], []);
    await expect(conversationsRouter.createCaller(context).sendMessage({ id: 500, content: "Test" })).rejects.toThrow(
      /not in your school/
    );
    expect(db.insert).not.toHaveBeenCalled();
  });
  it("requires valid campaign audience and content", () => {
    expect(campaignFields.safeParse(campaign).success).toBe(true);
    expect(campaignFields.safeParse({ ...campaign, audience: "leads" }).success).toBe(false);
    expect(campaignFields.safeParse({ ...campaign, channel: "sms", message: "x".repeat(481) }).success).toBe(false);
  });
  it("uses exact member identities, draft revision and campaign for approval", () => {
    const digest = audienceStamp([5, 8], 2, 11);
    expect(audienceStamp([8, 5, 8], 2, 11)).toBe(digest);
    expect(audienceStamp([8, 4], 2, 11)).not.toBe(digest);
    expect(audienceStamp([8, 5], 3, 11)).not.toBe(digest);
    expect(audienceStamp([8, 5], 2, 12)).not.toBe(digest);
  });
  it("rejects missing membership, read-only and non-admin approval", async () => {
    for (const roles of [[], [{ role: "read_only" }], [{ role: "staff" }]]) {
      const { db } = dbFixture(roles);
      await expect(campaignsRouter.createCaller(context).publish({ id: 11, stamp: "x".repeat(64) })).rejects.toThrow();
      expect(db.transaction).not.toHaveBeenCalled();
    }
  });
  it("does not post if the audience changed between review and approval", async () => {
    const { db } = dbFixture([{ role: "owner" }], [campaign], [{ id: 6 }]);
    await expect(
      campaignsRouter.createCaller(context).publish({ id: 11, stamp: audienceStamp([5], 2, 11) })
    ).rejects.toThrow(/Audience or message changed/);
    expect(db.insert).not.toHaveBeenCalled();
  });
  it("prevents duplicate postings if a concurrent transaction already published", async () => {
    const { db } = dbFixture([{ role: "owner" }], [campaign], [{ id: 6 }], [{ affectedRows: 0 }]);
    await expect(
      campaignsRouter.createCaller(context).publish({ id: 11, stamp: audienceStamp([6], 2, 11) })
    ).rejects.toThrow(/already been published/);
    expect(db.insert).not.toHaveBeenCalled();
  });
  it("posts to the member portal only after explicit approval", async () => {
    const { inserted } = dbFixture([{ role: "owner" }], [campaign], [{ id: 6 }], [{ affectedRows: 1 }]);
    const result = await campaignsRouter.createCaller(context).publish({ id: 11, stamp: audienceStamp([6], 2, 11) });
    expect(result.count).toBe(1);
    expect(inserted).toEqual([
      [expect.objectContaining({ studentId: 6, senderId: 3, content: campaign.message, isRead: 0 })],
    ]);
  });
  it("keeps follow-up tasks scoped and in chronological order", () => {
    const steps = [
      { label: "Review", hours: 0 },
      { label: "Check in", hours: 24 },
    ];
    expect(sequenceSteps.safeParse(steps).success).toBe(true);
    expect(sequenceSteps.safeParse([...steps].reverse()).success).toBe(false);
    const rows = taskRows(42, 14, 1, steps, 1000000);
    expect(rows[1].due - rows[0].due).toBe(86400);
    expect(rows.every(r => r.organizationId === 42 && r.leadId === 14)).toBe(true);
  });
});

describe("Public inquiry endpoint", () => {
  const phone = { org: 42, name: "Lee Example", phone: "+1 (999) 123-4567" };
  it("rejects unscoped requests, ambiguous names, old fake keys and invalid validation flags", async () => {
    const { db } = dbFixture();
    for (const change of [
      { org: undefined },
      { location: -1 },
      { name: "One" },
      { name: "" },
      { firstName: "Mixed" },
      { api_key: "old" },
      { validateOnly: "true" },
    ]) {
      await expect(receiveInquiry({ ...phone, ...change }, "invalid-web")).rejects.toThrow(/Check the school/);
    }
    expect(db.insert).not.toHaveBeenCalled();
  });
  it("validates the school without creating a lead from the settings page", async () => {
    const { db } = dbFixture([{ name: "School", state: "trial" }]);
    const res: any = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await handleLeadWebhook({ ip: "check", is: () => true, body: { ...phone, validateOnly: true } } as any, res);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, created: false });
    expect(db.insert).not.toHaveBeenCalled();
  });
  it("blocks mismatched location scope and cancelled schools", async () => {
    for (const result of [[], [{ name: "Site", org: 42 }]]) {
      const { db } = dbFixture(result, [{ name: "School", state: "cancelled" }]);
      await expect(receiveInquiry({ ...phone, location: 10 }, "site")).rejects.toThrow(/confirm this school/);
      expect(db.insert).not.toHaveBeenCalled();
    }
  });
  it("creates a scoped inquiry with attribution without changing existing contacts or revealing a lead ID", async () => {
    const { db, inserted } = dbFixture([{ name: "Studio", org: 42 }], [{ name: "School", state: "active" }], []);
    const result = await webhookRouter
      .createCaller(context)
      .createLead({ ...phone, location: 5, utm_campaign: "Website" });
    expect(result).toEqual({ success: true, created: true });
    expect(inserted).toEqual([
      expect.objectContaining({
        firstName: "Lee",
        lastName: "Example",
        organizationId: 42,
        locationId: 5,
        utmCampaign: "Website",
      }),
    ]);
    expect(db.update).not.toHaveBeenCalled();
  });
  it("rate limits repeated submissions before any database action", async () => {
    const { db } = dbFixture();
    for (let i = 0; i < 15; i++) await expect(receiveInquiry({}, "limited")).rejects.toThrow(/Check the school/);
    await expect(receiveInquiry(phone, "limited")).rejects.toThrow(/wait a minute/);
    expect(db.select).not.toHaveBeenCalled();
  });
});
