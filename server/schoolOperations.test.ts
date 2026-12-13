import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { drizzle } from "drizzle-orm/mysql-proxy";
import type { TrpcContext } from "./_core/context";
import { router } from "./_core/trpc";
import { schoolAccess } from "./schoolManagement";
import { waiverRouter, approvedDestination } from "./waiverRouter";
import { schoolReport } from "./schoolReport";
import { merchandiseRouter } from "./merchandiseRouter";

vi.mock("./db", () => ({ getDb: async () => db }));
vi.mock("./stockAlertEngine", () => ({}));
vi.mock("./lib/reorder-analytics", () => ({}));

const calls: { sql: string; params: unknown[] }[] = [];
let leadRows: Array<[string | null, number, number]>;
let failedSource = "",
  affectedRows = 1;
const db = drizzle(async (sql, params, method) => {
  calls.push({ sql, params });
  if (failedSource && sql.includes(failedSource))
    throw new Error("Missing source");
  if (method === "execute") return { rows: [{ affectedRows, insertId: 7 }] };
  if (sql.includes("student_attendance"))
    return {
      rows: [
        ["2026-12-13", "attended", 5],
        ["2026-12-13", "missed", 1],
        ["2026-12-13", "excused", 2],
      ],
    };
  if (sql.includes("student_tuition")) return { rows: [[3]] };
  if (sql.includes("from `leads`")) return { rows: leadRows };
  if (sql.includes("from `students`")) return { rows: [["2026-12-13", 2]] };
  return { rows: [] };
});
const root = router({ schoolReport, merchandise: merchandiseRouter });
const ctx = (role: TrpcContext["organizationRole"] = "owner") =>
  ({
    db,
    user: { id: 5 },
    organizationRole: role,
    currentOrganizationId: 42,
  }) as unknown as TrpcContext;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-13T23:59:00Z"));
  calls.length = 0;
  affectedRows = 1;
  failedSource = "";
  leadRows = [["2026-12-13", 108, 100]];
});
afterEach(() => vi.useRealTimers());

describe("school operations", () => {
  it("fails closed without a validated school role or user", () => {
    expect(() => schoolAccess(ctx(null))).toThrow();
    expect(() =>
      schoolAccess({ ...ctx(), currentOrganizationId: null })
    ).toThrow();
    expect(() => schoolAccess({ ...ctx(), user: null })).toThrow();
    expect(schoolAccess(ctx("staff")).canManage).toBe(false);
    expect(schoolAccess(ctx("admin")).canManage).toBe(true);
  });
  it("does not accept a catalog write from staff or a pickup from a viewer", async () => {
    await expect(
      root
        .createCaller(ctx("staff"))
        .merchandise.updateStock({ itemId: 10, newQuantity: 11 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      root.createCaller(ctx("read_only")).merchandise.markHandedOut({ id: 10 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(calls).toHaveLength(0);
  });
  it("binds the school in the catalog and pickup SQL and rejects unowned assignments", async () => {
    const api = root.createCaller(ctx()).merchandise;
    await api.getItems();
    await api.getStatistics();
    await api.getPendingFulfillments({ status: "pending" });
    await expect(api.markHandedOut({ id: 99 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(calls).toHaveLength(4);
    for (const c of calls) {
      expect(c.sql).toMatch(/organization_?id/i);
      expect(c.params).toContain(42);
    }
    expect(calls[0].sql).toContain("merchandise_items.organization_id");
    expect(calls[2].sql).toContain("`students`.`organizationId`");
    expect(calls.every(c => c.sql.startsWith("select"))).toBe(true);
  });
  it("checks token, status and expiry in the same update for both receipt paths", async () => {
    const api = root.createCaller({ ...ctx(), user: null }).merchandise,
      token = "a".repeat(64);
    await api.confirmReceipt({ token });
    affectedRows = 0;
    await expect(
      api.markDisputed({ token, reason: "Missing item" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(calls).toHaveLength(2);
    for (const c of calls) {
      expect(c.sql).toMatch(
        /where.*confirmationToken.*fulfillmentStatus.*confirmationTokenExpiry.*CURRENT_TIMESTAMP/
      );
      expect(c.params).toContain("handed_out");
      expect(c.params).toContain(token);
    }
  });
  it("groups actual outcomes, scopes each source and excludes known sample leads", async () => {
    const report = await root.createCaller(ctx()).schoolReport({ days: 7 });
    expect([report.start, report.end, report.paid]).toEqual([
      "2026-12-07",
      "2026-12-13",
      3,
    ]);
    expect(report.days).toHaveLength(7);
    expect(report.days[0].members).toEqual(0);
    expect(report.days.at(-1)).toEqual({
      day: "2026-12-13",
      attended: 5,
      missed: 1,
      excused: 2,
      members: 2,
      leads: 8,
      sampleLeads: 100,
    });
    expect(calls).toHaveLength(4);
    for (const c of calls) {
      expect(c.params).toContain(42);
      expect(c.params).toContain("2026-12-14");
    }
    expect(calls.find(c => c.sql.includes("from `leads`"))?.params).toContain(
      "Fictitious - Lead Orbit Test"
    );
  });
  it("matches the entire school pipeline, keeping samples and older records out of new leads", async () => {
    leadRows = [
      [null, 17, 0],
      ["2026-12-13", 101, 100],
    ];
    for (const days of [7, 30, 90] as const) {
      const report = await root.createCaller(ctx()).schoolReport({ days });
      expect(report.leadCounts).toEqual({ total: 118, samples: 100 });
      expect(report.days.reduce((sum, d) => sum + (d.leads ?? 0), 0)).toBe(1);
      expect(report.days.at(-1)?.sampleLeads).toBe(100);
      const query = calls.filter(c => c.sql.includes("from `leads`")).at(-1)!;
      expect(query.sql).toMatch(
        /where `leads`\.`organizationId` = \? group by `lead_day`$/i
      );
      expect(query.params).toEqual([
        report.start,
        "2026-12-14",
        "Fictitious - Lead Orbit Test",
        42,
      ]);
    }
  });
  it("distinguishes no leads from a failed lead query", async () => {
    leadRows = [];
    const caller = root.createCaller(ctx("staff"));
    const empty = await caller.schoolReport({ days: 30 });
    expect(empty.leadCounts).toEqual({ total: 0, samples: 0 });
    expect(empty.days.every(d => d.leads === 0 && d.sampleLeads === 0)).toBe(
      true
    );
    failedSource = "from `leads`";
    const failed = await caller.schoolReport({ days: 30 });
    expect(failed.leadCounts).toBeNull();
    expect(failed.available.leads).toBe(false);
    expect(
      failed.days.every(d => d.leads === null && d.sampleLeads === null)
    ).toBe(true);
  });
  it("marks failures unavailable and does not query staff tuition details", async () => {
    failedSource = "student_attendance";
    const report = await root
      .createCaller(ctx("staff"))
      .schoolReport({ days: 90 });
    expect(report.available.attendance).toBe(false);
    expect(report.days.every(d => d.attended === null)).toBe(true);
    expect(report.paid).toBeNull();
    expect(calls.some(c => c.sql.includes("student_tuition"))).toBe(false);
  });
});

describe("waiver register", () => {
  it("keeps students without records, scopes membership and omits private signature fields", async () => {
    await waiverRouter.createCaller(ctx("staff")).register();
    const q = calls[0];
    expect(q.sql).toContain("left join `signed_waivers`");
    expect(q.sql).toMatch(/where.*organizationId/);
    expect(q.sql).not.toMatch(
      /signatureData|pdfUrl|signerEmail|ipAddress|signerName/
    );
    expect(q.params).toContain(42);
    await expect(
      waiverRouter.createCaller(ctx(null)).register()
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("requires a school manager and a reviewed public destination", async () => {
    expect(approvedDestination("https://forms.example.org/academy")).toBe(
      "https://forms.example.org/academy"
    );
    for (const link of [
      "http://example.org",
      "https://127.0.0.1/",
      "//example.org",
      "javascript:void(0)",
      "https://a.org/?token=x",
      "https://user@example.org",
    ]) {
      expect(approvedDestination(link)).toBeNull();
    }
    await expect(
      waiverRouter
        .createCaller(ctx("staff"))
        .saveForm({ url: "https://example.org", reviewed: true })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      waiverRouter
        .createCaller(ctx())
        .saveForm({ url: "http://example.org", reviewed: true })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(calls).toHaveLength(0);
  });
});
