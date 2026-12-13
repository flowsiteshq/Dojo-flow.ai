import { z } from "zod";
import { router, protectedProcedure } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import {
  organizations as schools,
  organizationUsers,
  users,
  students,
  subscriptionPlans,
  organizationSubscriptions,
  aiCreditBalance as credits,
  teamMembers,
  accountFlags,
} from "../drizzle/schema";
import { eq, desc, and, sql, like, count, inArray, isNotNull } from "drizzle-orm";

// A school owner, local admin, or support account is not a platform administrator.
const platform = protectedProcedure.use(async ({ ctx, next }) => {
  if (ctx.user.globalRole !== "platform_admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Platform admin access required" });
  }
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Database unavailable" });
  return next({ ctx: { ...ctx, adminDb: db } });
});
const identity = {
  id: schools.id,
  name: schools.name,
  status: schools.subscriptionStatus,
  city: schools.city,
  state: schools.state,
  joinedDate: schools.createdAt,
  lastActivity: schools.lastActivity,
  onboarding: schools.onboardingStatus,
  trialEndsAt: schools.trialEndsAt,
};
const paging = {
  limit: z.number().int().min(1).max(50).default(20),
  offset: z.number().int().min(0).max(10000000).default(0),
};
const schoolId = z.number().int().positive();
const status = z.enum(["all", "trial", "active", "past_due", "cancelled", "inactive", "at-risk", "onboarding"]);
export const masterDashboardRouter = router({
  getStats: platform.query(async ({ ctx: { adminDb: db } }) => {
    const [statuses, progress, [roster]] = await Promise.all([
      db.select({ name: schools.subscriptionStatus, value: count() }).from(schools).groupBy(schools.subscriptionStatus),
      db.select({ name: schools.onboardingStatus, value: count() }).from(schools).groupBy(schools.onboardingStatus),
      db.select({ total: count() }).from(students).where(isNotNull(students.organizationId)),
    ]);
    return { statuses, progress, students: roster.total };
  }),
  getSchools: platform
    .input(z.object({ ...paging, status: status.default("all"), search: z.string().trim().max(120).default("") }))
    .query(async ({ ctx: { adminDb: db }, input }) => {
      const filter = and(
        input.search ? like(schools.name, "%" + input.search + "%") : undefined,
        input.status === "all"
          ? undefined
          : input.status === "onboarding"
            ? inArray(schools.onboardingStatus, ["not_started", "in_progress"])
            : input.status === "at-risk"
              ? inArray(schools.subscriptionStatus, ["past_due", "inactive", "cancelled"])
              : eq(schools.subscriptionStatus, input.status)
      );
      const [[summary], rows] = await Promise.all([
        db.select({ total: count() }).from(schools).where(filter),
        db
          .select({ ...identity, plan: subscriptionPlans.name })
          .from(schools)
          .leftJoin(subscriptionPlans, eq(subscriptionPlans.id, schools.planId))
          .where(filter)
          .orderBy(desc(schools.createdAt), desc(schools.id))
          .limit(input.limit)
          .offset(input.offset),
      ]);
      return { schools: rows, total: summary.total };
    }),
  getUsage: platform.input(z.object(paging)).query(async ({ ctx: { adminDb: db }, input }) => {
    const [[summary], rows] = await Promise.all([
      db
        .select({ total: count(), used: sql<number>`COALESCE(SUM(${credits.periodUsed}),0)`.mapWith(Number) })
        .from(credits)
        .innerJoin(schools, eq(schools.id, credits.organizationId)),
      db
        .select({
          id: credits.id,
          schoolId: schools.id,
          name: schools.name,
          used: credits.periodUsed,
          allowance: credits.periodAllowance,
          balance: credits.balance,
          nextReset: credits.nextResetAt,
        })
        .from(credits)
        .innerJoin(schools, eq(schools.id, credits.organizationId))
        .orderBy(desc(credits.periodUsed), desc(credits.id))
        .limit(input.limit)
        .offset(input.offset),
    ]);
    return { ...summary, rows };
  }),
  getFlags: platform
    .input(z.object({ ...paging, resolved: z.boolean().default(false) }))
    .query(async ({ ctx: { adminDb: db }, input }) => {
      const filter = eq(accountFlags.resolved, input.resolved ? 1 : 0);
      const [[summary], rows] = await Promise.all([
        db
          .select({ total: count() })
          .from(accountFlags)
          .innerJoin(schools, eq(schools.id, accountFlags.organizationId))
          .where(filter),
        db
          .select({
            id: accountFlags.id,
            schoolId: schools.id,
            name: schools.name,
            kind: accountFlags.flagType,
            notes: accountFlags.notes,
            createdAt: accountFlags.createdAt,
          })
          .from(accountFlags)
          .innerJoin(schools, eq(schools.id, accountFlags.organizationId))
          .where(filter)
          .orderBy(desc(accountFlags.createdAt), desc(accountFlags.id))
          .limit(input.limit)
          .offset(input.offset),
      ]);
      return { ...summary, rows };
    }),
  getSchoolDetails: platform
    .input(z.object({ schoolId }))
    .query(async ({ ctx: { adminDb: db }, input: { schoolId: id } }) => {
      const [school] = await db
        .select({
          ...identity,
          timezone: schools.timezone,
          address: schools.address,
          plan: subscriptionPlans.name,
          step: schools.onboardingStep,
        })
        .from(schools)
        .leftJoin(subscriptionPlans, eq(subscriptionPlans.id, schools.planId))
        .where(eq(schools.id, id))
        .limit(1);
      if (!school) throw new TRPCError({ code: "NOT_FOUND", message: "School not found" });
      const [members, [roster], [team], [billing], [ai], flags] = await Promise.all([
        db
          .select({ id: organizationUsers.id, name: users.name, email: users.email, role: organizationUsers.role })
          .from(organizationUsers)
          .innerJoin(users, eq(users.id, organizationUsers.userId))
          .where(eq(organizationUsers.organizationId, id))
          .orderBy(organizationUsers.id),
        db.select({ total: count() }).from(students).where(eq(students.organizationId, id)),
        db
          .select({ total: count() })
          .from(teamMembers)
          .where(and(eq(teamMembers.organizationId, id), eq(teamMembers.isActive, 1))),
        db
          .select({
            status: organizationSubscriptions.status,
            cycle: organizationSubscriptions.billingCycle,
            end: organizationSubscriptions.currentPeriodEnd,
          })
          .from(organizationSubscriptions)
          .where(eq(organizationSubscriptions.organizationId, id))
          .orderBy(desc(organizationSubscriptions.updatedAt), desc(organizationSubscriptions.id))
          .limit(1),
        db
          .select({ balance: credits.balance, used: credits.periodUsed, allowance: credits.periodAllowance })
          .from(credits)
          .where(eq(credits.organizationId, id))
          .orderBy(desc(credits.updatedAt), desc(credits.id))
          .limit(1),
        db
          .select({ id: accountFlags.id, kind: accountFlags.flagType, notes: accountFlags.notes })
          .from(accountFlags)
          .where(and(eq(accountFlags.organizationId, id), eq(accountFlags.resolved, 0)))
          .orderBy(desc(accountFlags.createdAt)),
      ]);
      return {
        school,
        members,
        students: roster.total,
        staff: team.total,
        billing: billing || null,
        ai: ai || null,
        flags,
      };
    }),
});
