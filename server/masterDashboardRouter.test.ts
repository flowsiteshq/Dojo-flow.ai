import { it, expect, vi, beforeEach } from "vitest";
import { masterDashboardRouter } from "./masterDashboardRouter";
import { platformAdminAuthRouter } from "./platformAdminAuth";
import { issueSession, loginBlocked } from "./auth/localSession";
import { getDb } from "./db";
vi.mock("./db", () => ({ getDb: vi.fn() }));
vi.mock("./auth/localSession", () => ({ issueSession: vi.fn(), loginBlocked: vi.fn(() => false) }));
vi.mock("bcryptjs", () => ({ default: { compare: vi.fn(async () => true) } }));
const context = { req: { ip: "test" }, res: {}, user: { role: "admin", globalRole: "none" } } as any;
beforeEach(() => {
  vi.clearAllMocks();
});
it("rejects school administrators, support, and unsigned users before loading platform data", async () => {
  for (const user of [context.user, { globalRole: "support" }, null]) {
    const caller = masterDashboardRouter.createCaller({ ...context, user });
    for (const check of [
      caller.getFlags({}),
      caller.getUsage({}),
      caller.getStats(),
      caller.getSchools({}),
      caller.getSchoolDetails({ schoolId: 12 }),
    ]) {
      await expect(check).rejects.toThrow();
    }
  }
  expect(getDb).not.toHaveBeenCalled();
});
it("prevents sign-in for non-platform users, issues a signed session for an authorized administrator", async () => {
  const user = { password: "mock", globalRole: "none" };
  const db = { select: () => ({ from: () => ({ where: () => ({ limit: async () => [user] }) }) }) };
  vi.mocked(getDb).mockResolvedValue(db as any);
  const caller = platformAdminAuthRouter.createCaller(context);
  const data = { email: "test@example.org", password: "not-a-password" };
  await expect(caller.login(data)).rejects.toThrow();
  expect(issueSession).not.toHaveBeenCalled();
  user.globalRole = "platform_admin";
  expect(await caller.login(data)).toEqual({ success: true });
  expect(issueSession).toHaveBeenCalledOnce();
  vi.mocked(loginBlocked).mockReturnValueOnce(true);
  await expect(caller.login(data)).rejects.toThrow(/Too many/);
  expect(issueSession).toHaveBeenCalledOnce();
});
