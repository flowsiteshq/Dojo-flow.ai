import { describe, it, expect } from "vitest";
import { assertSchool, completedSubscription } from "./commercePolicy";
import { checkVisitRate, normalizeKioskPhone } from "./kioskAccess";
import { billingRouter } from "./billingRouter";
import { openTuition } from "./tuitionLedger";
import { onboardingRouter } from "./onboardingRouter";
import { billingOwnerProcedure } from "./commerceAccess";
import { router } from "./_core/trpc";
import type { TrpcContext } from "./_core/context";

describe("school commerce", () => {
  const paid = {
    mode: "subscription",
    metadata: { organizationId: "42" },
    subscription: "sub_test",
    customer: "cus_test",
    status: "complete",
    payment_status: "paid",
  } as const;
  it("requires a completed paid subscription for the active school", () => {
    expect(completedSubscription(paid, 42)).toBe(true);
    expect(completedSubscription({ ...paid, status: "open" }, 42)).toBe(false);
    expect(completedSubscription({ ...paid, mode: "payment" }, 42)).toBe(false);
    expect(completedSubscription({ ...paid, subscription: null }, 42)).toBe(
      false
    );
    expect(
      completedSubscription({ ...paid, payment_status: "unpaid" }, 42)
    ).toBe(false);
    expect(completedSubscription(paid, 7)).toBe(false);
  });
  it("accepts no-payment-required only for the trial", () => {
    const trial = { ...paid, payment_status: "no_payment_required" } as const;
    expect(completedSubscription(trial, 42)).toBe(false);
    expect(
      completedSubscription(
        {
          ...trial,
          metadata: { organizationId: "42", trialType: "trial_7day" },
        },
        42
      )
    ).toBe(true);
  });
  it("rejects foreign or missing organization context", () => {
    expect(() => assertSchool(null, 42)).toThrow();
    expect(() => assertSchool(0, 0)).toThrow();
    expect(() => assertSchool(42, 43)).toThrow();
    expect(() => assertSchool(42, 42)).not.toThrow();
  });
  it("rejects anonymous or foreign workspace changes before a database call", async () => {
    const signed = onboardingRouter.createCaller({
      user: { id: 7 },
    } as TrpcContext);
    await expect(signed.createWorkspace({ userId: 8 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const anonymous = onboardingRouter.createCaller({
      user: null,
    } as TrpcContext);
    await expect(anonymous.getProgress({ userId: 7 })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
  it("limits processor administration to owners and administrators", async () => {
    const testing = router({ status: billingOwnerProcedure.query(() => true) });
    const caller = (role: string) =>
      testing.createCaller({
        user: { id: 77 },
        organizationRole: role,
        currentOrganizationId: 42,
      } as TrpcContext);
    await expect(caller("staff").status()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(caller("owner").status()).resolves.toBe(true);
    await expect(caller("admin").status()).resolves.toBe(true);
  });
});
describe("front desk", () => {
  it("requires a full phone match", () => {
    expect(normalizeKioskPhone("+1 (800) 555-0100")).toEqual(
      normalizeKioskPhone("8005550100")
    );
    expect(normalizeKioskPhone("0100")).toBeNull();
    expect(normalizeKioskPhone("+44 20 1234 5678")).toBe("442012345678");
    expect(normalizeKioskPhone(null)).toBeNull();
  });
  it("limits repeated attempts without blocking another kiosk", () => {
    for (let i = 0; i < 40; i++) checkVisitRate("test", 100);
    expect(() => checkVisitRate("test", 101)).toThrow();
    expect(() => checkVisitRate("other", 101)).not.toThrow();
    expect(() => checkVisitRate("test", 60100)).not.toThrow();
  });
});

describe("open tuition", () => {
  it("restricts the ledger to an admin in the active school and errors without a database", async () => {
    const caller = (role: string) =>
      billingRouter.createCaller({
        user: { id: 77 },
        organizationRole: role,
        currentOrganizationId: 42,
        db: null,
      } as TrpcContext);
    await expect(
      caller("staff").getOpenTuition({ organizationId: 42 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      caller("owner").getOpenTuition({ organizationId: 17 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      caller("admin").getOpenTuition({ organizationId: 42 })
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
  const today = "2026-12-13";
  const row = {
    id: 44,
    studentId: 92,
    firstName: "Alex",
    lastName: "Example",
    amount: 1025,
    dueDate: "2026-12-13 00:00:00",
    status: "pending",
  } as const;
  it("matches the school-day overdue rule without marking today's invoices late", () => {
    const result = openTuition(
      [
        { ...row, dueDate: "2026-12-12 23:59:59" },
        row,
        { ...row, status: "overdue" },
        { ...row, status: "paid" },
        { ...row, status: "cancelled" },
      ],
      today
    );
    expect(result.map(r => r.overdue)).toEqual([true, false, true]);
    expect(result[1]).toMatchObject({
      studentId: 92,
      name: "Alex Example",
      due: today,
      amountCents: 1025,
    });
  });
  it("does not substitute a zero or default date for corrupt records", () => {
    expect(() =>
      openTuition([{ ...row, amount: Number.NaN }], today)
    ).toThrow();
    expect(() =>
      openTuition([{ ...row, dueDate: "2026-02-30" }], today)
    ).toThrow();
  });
});
