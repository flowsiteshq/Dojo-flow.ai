import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { protectedProcedure, router } from "./_core/trpc";
import {
  locations,
  onboardingProgress,
  organizations,
  organizationUsers,
  users,
} from "../drizzle/schema";

const school = z.object({
  schoolName: z.string().trim().min(1).max(200),
  address: z.string().trim().max(500).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(50).optional(),
  zipCode: z.string().trim().max(20).optional(),
  timezone: z
    .string()
    .max(100)
    .refine(value => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, "Select a valid time zone"),
});

const personal = protectedProcedure
  .input(z.object({ userId: z.number().int().positive() }))
  .use(({ ctx, input, next }) => {
    if (input.userId !== ctx.user.id)
      throw new TRPCError({ code: "FORBIDDEN" });
    if (!ctx.db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return next({ ctx: { db: ctx.db } });
  });

function readSchool(raw?: string | null) {
  if (!raw) return null;
  try {
    return school.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

// No client-supplied payment state, plan activation, or account data. Checkout
// and email verification are distinct from creating a trial workspace.
export const onboardingRouter = router({
  getProgress: personal.query(async ({ ctx }) => {
    const [progress] = await ctx.db
      .select({ schoolData: onboardingProgress.schoolData })
      .from(onboardingProgress)
      .where(eq(onboardingProgress.userId, ctx.user.id))
      .orderBy(desc(onboardingProgress.id))
      .limit(1);
    return {
      organizationId: ctx.currentOrganizationId,
      schoolData: readSchool(progress?.schoolData),
    };
  }),
  saveSchoolProfile: personal.input(school).mutation(async ({ ctx, input }) => {
    const userId = ctx.user.id;
    const data = {
      schoolData: JSON.stringify(school.parse(input)),
      currentStep: 3,
    };
    await ctx.db.transaction(async tx => {
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .for("update");
      const [progress] = await tx
        .select()
        .from(onboardingProgress)
        .where(eq(onboardingProgress.userId, userId))
        .orderBy(desc(onboardingProgress.id))
        .limit(1);
      if (progress?.isCompleted || ctx.currentOrganizationId)
        throw new TRPCError({ code: "CONFLICT" });
      if (progress)
        await tx
          .update(onboardingProgress)
          .set(data)
          .where(eq(onboardingProgress.id, progress.id));
      else await tx.insert(onboardingProgress).values({ userId, ...data });
    });
    return { success: true };
  }),
  createWorkspace: personal.mutation(async ({ ctx }) => {
    const userId = ctx.user.id;
    return ctx.db.transaction(async tx => {
      // Serialize concurrent retries, including the first request without a progress row.
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .for("update");
      const [existing] = await tx
        .select()
        .from(organizationUsers)
        .where(eq(organizationUsers.userId, userId))
        .limit(1);
      if (existing) return { organizationId: existing.organizationId };
      const [progress] = await tx
        .select()
        .from(onboardingProgress)
        .where(eq(onboardingProgress.userId, userId))
        .orderBy(desc(onboardingProgress.id))
        .limit(1);
      const data = readSchool(progress?.schoolData);
      if (!data || progress.isCompleted)
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Save your school details first.",
        });
      const { schoolName: name, ...details } = data;
      const timestamp = (date: Date) =>
        date.toISOString().slice(0, 19).replace("T", " ");
      const [result] = await tx.insert(organizations).values({
        name,
        ...details,
        subscriptionStatus: "trial",
        trialEndsAt: timestamp(new Date(Date.now() + 14 * 86400000)),
      });
      const organizationId = Number(result.insertId);
      if (!organizationId)
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await tx
        .insert(organizationUsers)
        .values({ userId, organizationId, role: "owner", isPrimary: 1 });
      await tx.insert(locations).values({ name, organizationId, ...details });
      await tx
        .update(onboardingProgress)
        .set({ isCompleted: 1, completedAt: timestamp(new Date()) })
        .where(eq(onboardingProgress.id, progress.id));
      return { organizationId };
    });
  }),
});
