import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, eq, count, desc, asc, sql } from "drizzle-orm";
import { leads, leadActivities, leadSources } from "../drizzle/schema";
import { orgScopedProcedure, router } from "./_core/trpc";
import {
  calculateLeadScore,
  getScoreColor,
  getScoreLabel,
  recalculateAllLeadScores,
  updateLeadScore,
} from "./leadScoring";

const id = z.number().int().positive();
const stages = {
  new_lead: "New Lead",
  attempting_contact: "Attempting Contact",
  contact_made: "Contact Made",
  intro_scheduled: "Intro Scheduled",
  offer_presented: "Offer Presented",
  enrolled: "Enrolled",
  nurture: "Nurture",
  lost_winback: "Lost/Winback",
} as const;
const stageAliases = {
  new_lead: "new",
  attempting_contact: "contacted",
  contact_made: "contacted",
  intro_scheduled: "trial_scheduled",
  offer_presented: "proposal_sent",
  enrolled: "won",
  nurture: "contacted",
  lost_winback: "lost",
} as const;
type Stage = keyof typeof stages;
const stageKeys = Object.keys(stages) as Stage[];
const details = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  email: z.union([z.string().trim().email().max(320), z.literal("")]).nullish(),
  phone: z.string().trim().max(20).nullish(),
  source: z.string().trim().max(100).nullish(),
  interestedProgram: z.string().trim().max(100).nullish(),
  notes: z.string().trim().max(15000).nullish(),
  nextFollowUpDate: z.string().date().nullish(),
});
function contactData({ nextFollowUpDate, ...rest }: z.infer<typeof details>) {
  return {
    ...rest,
    nextFollowUpDate: nextFollowUpDate
      ? nextFollowUpDate + " 12:00:00"
      : nextFollowUpDate,
  };
}
const procedure = orgScopedProcedure.use(({ ctx, next }) => {
  if (!ctx.db)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Database unavailable",
    });
  return next({ ctx: { ...ctx, db: ctx.db } });
});
function notFound(): never {
  throw new TRPCError({
    code: "NOT_FOUND",
    message: "Record not found in this school.",
  });
}
const scope = (org: number, leadId: number) =>
  and(eq(leads.id, leadId), eq(leads.organizationId, org));
const leadProcedure = procedure
  .input(z.object({ leadId: id }))
  .use(async ({ ctx, input, next }) => {
    const [lead] = await ctx.db
      .select({ id: leads.id })
      .from(leads)
      .where(scope(ctx.currentOrganizationId, input.leadId));
    if (!lead) notFound();
    return next();
  });

export const leadSourcesRouter = router({
  list: procedure.query(({ ctx }) =>
    ctx.db
      .select()
      .from(leadSources)
      .where(eq(leadSources.orgId, ctx.currentOrganizationId))
      .orderBy(leadSources.name)
  ),
  create: procedure
    .input(z.object({ name: z.string().trim().min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      const [duplicate] = await ctx.db
        .select({ id: leadSources.id })
        .from(leadSources)
        .where(
          and(
            eq(leadSources.orgId, ctx.currentOrganizationId),
            eq(leadSources.name, input.name)
          )
        )
        .limit(1);
      if (duplicate)
        throw new TRPCError({
          code: "CONFLICT",
          message: "This source already exists.",
        });
      const [result] = await ctx.db.insert(leadSources).values({
        orgId: ctx.currentOrganizationId,
        name: input.name,
        isActive: 1,
      });
      return { success: true, id: result.insertId };
    }),
  toggle: procedure
    .input(z.object({ id, isActive: z.number().int().min(0).max(1) }))
    .mutation(async ({ ctx, input }) => {
      const [result] = await ctx.db
        .update(leadSources)
        .set({ isActive: input.isActive })
        .where(
          and(
            eq(leadSources.id, input.id),
            eq(leadSources.orgId, ctx.currentOrganizationId)
          )
        );
      if (!result.affectedRows) notFound();
      return { success: true };
    }),
});

function row(lead: typeof leads.$inferSelect, status: Stage) {
  return {
    id: lead.id,
    first_name: lead.firstName,
    last_name: lead.lastName,
    email: lead.email,
    phone: lead.phone,
    source: lead.source,
    notes: lead.notes,
    message: lead.message,
    lead_score: lead.leadScore,
    interested_program: lead.interestedProgram,
    next_follow_up: lead.nextFollowUpDate?.slice(0, 10) ?? null,
    created_at: lead.createdAt,
    updated_at: lead.updatedAt,
    status,
  };
}
const trialMeetings = and(
  eq(leadActivities.type, "meeting"),
  sql`${leadActivities.metadata} LIKE '{"dfTrial":%'`
);
function trialDate(metadata: string | null) {
  if (!metadata) return null;
  try {
    const date = z.string().datetime().safeParse(JSON.parse(metadata).dfTrial);
    return date.success && Date.parse(date.data) > Date.now()
      ? date.data
      : null;
  } catch {
    return null;
  }
}

export const leadsRouter = router({
  // A staff appointment is a timeline meeting, never a class registration.
  trialAppointments: procedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({
        id: leadActivities.id,
        leadId: leadActivities.leadId,
        metadata: leadActivities.metadata,
      })
      .from(leadActivities)
      .innerJoin(leads, eq(leads.id, leadActivities.leadId))
      .where(
        and(eq(leads.organizationId, ctx.currentOrganizationId), trialMeetings)
      );
    return rows.flatMap(row => {
      const startsAt = trialDate(row.metadata);
      return startsAt ? [{ id: row.id, leadId: row.leadId, startsAt }] : [];
    });
  }),
  changeTrial: procedure
    .input(
      z.discriminatedUnion("action", [
        z.object({
          action: z.literal("schedule"),
          leadId: id,
          startsAt: z.string().datetime(),
        }),
        z.object({
          action: z.literal("cancel"),
          leadId: id,
          appointmentId: id,
        }),
      ])
    )
    .mutation(async ({ ctx, input }) => {
      if (
        !["owner", "admin", "staff", "instructor"].includes(
          ctx.organizationRole ?? ""
        )
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Staff access required.",
        });
      }
      const condition = scope(ctx.currentOrganizationId, input.leadId);
      return ctx.db.transaction(async tx => {
        // Serialize schedule and cancel requests on the lead, including when no appointment exists yet.
        const [lead] = await tx
          .select({ status: leads.status, stage: leads.stage })
          .from(leads)
          .where(condition)
          .for("update");
        if (!lead) notFound();
        const appointments = await tx
          .select({
            id: leadActivities.id,
            metadata: leadActivities.metadata,
            previousStatus: leadActivities.previousStatus,
          })
          .from(leadActivities)
          .where(and(eq(leadActivities.leadId, input.leadId), trialMeetings))
          .for("update");
        const active = appointments.find(row => !!trialDate(row.metadata));
        const actor = {
          leadId: input.leadId,
          createdById: ctx.user.id,
          createdByName: ctx.user.name,
        };
        if (input.action === "schedule") {
          if (Date.parse(input.startsAt) <= Date.now())
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "Choose a future date and time.",
            });
          if (active)
            throw new TRPCError({
              code: "CONFLICT",
              message:
                "This lead already has a trial. Cancel it before rescheduling.",
            });
          if (lead.status === "Enrolled")
            throw new TRPCError({
              code: "CONFLICT",
              message: "This lead is already enrolled.",
            });
          await tx
            .insert(leadActivities)
            .values({
              ...actor,
              type: "meeting",
              title: "Trial appointment",
              content: input.startsAt,
              metadata: JSON.stringify({
                dfTrial: input.startsAt,
                priorStage: lead.stage,
              }),
              previousStatus: lead.status,
              newStatus: "Intro Scheduled",
            });
          await tx
            .update(leads)
            .set({ status: "Intro Scheduled", stage: "trial_scheduled" })
            .where(condition);
        } else {
          if (!active || active.id !== input.appointmentId)
            throw new TRPCError({
              code: "CONFLICT",
              message: "This appointment is no longer current.",
            });
          const prior = stageKeys.find(
            k => stages[k] === active.previousStatus
          );
          const restore =
            lead.status === "Intro Scheduled" &&
            lead.stage === "trial_scheduled" &&
            prior;
          const originalStage = z
            .enum(leads.stage.enumValues)
            .safeParse(JSON.parse(active.metadata!).priorStage);
          await tx
            .update(leadActivities)
            .set({ title: "Cancelled trial appointment", metadata: null })
            .where(
              and(
                eq(leadActivities.id, active.id),
                eq(leadActivities.leadId, input.leadId)
              )
            );
          await tx
            .insert(leadActivities)
            .values({
              ...actor,
              type: "note",
              title: "Trial cancelled",
              content: trialDate(active.metadata),
            });
          if (restore)
            await tx
              .update(leads)
              .set({
                status: stages[restore],
                stage: originalStage.success
                  ? originalStage.data
                  : stageAliases[restore],
              })
              .where(condition);
        }
        return { success: true };
      });
    }),

  getOrbitEngagements: procedure.query(({ ctx }) =>
    ctx.db
      .select({
        leadId: leadActivities.leadId,
        type: leadActivities.type,
        count: count(),
      })
      .from(leadActivities)
      .innerJoin(leads, eq(leadActivities.leadId, leads.id))
      .where(eq(leads.organizationId, ctx.currentOrganizationId))
      .groupBy(leadActivities.leadId, leadActivities.type)
  ),
  getByStatus: procedure.query(async ({ ctx }) => {
    const records = await ctx.db
      .select()
      .from(leads)
      .where(eq(leads.organizationId, ctx.currentOrganizationId))
      .orderBy(desc(leads.updatedAt), desc(leads.id));
    const groups = Object.fromEntries(
      stageKeys.map(k => [k, [] as Array<ReturnType<typeof row>>])
    ) as Record<Stage, Array<ReturnType<typeof row>>>;
    for (const lead of records) {
      const key = stageKeys.find(k => stages[k] === lead.status) ?? "new_lead";
      groups[key].push(row(lead, key));
    }
    return groups;
  }),
  create: procedure.input(details).mutation(async ({ ctx, input }) => {
    const [result] = await ctx.db.insert(leads).values({
      ...contactData(input),
      organizationId: ctx.currentOrganizationId,
      status: "New Lead",
    });
    const newLeadId = result.insertId;
    if (newLeadId) {
      void import("./services/automationEngine")
        .then(({ triggerAutomation }) =>
          triggerAutomation("new_lead", "lead", Number(newLeadId))
        )
        .catch(() => console.error("[Leads] Automation unavailable"));
    }
    return { success: true, id: newLeadId };
  }),
  update: procedure
    .input(details.extend({ id }))
    .mutation(async ({ ctx, input: { id, ...data } }) => {
      const [result] = await ctx.db
        .update(leads)
        .set(contactData(data))
        .where(scope(ctx.currentOrganizationId, id));
      if (!result.affectedRows) notFound();
      return { success: true };
    }),
  updateStatus: procedure
    .input(z.object({ id, status: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const status = stageKeys.find(
        k => input.status === k || input.status === stages[k]
      );
      if (!status)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Choose a valid stage.",
        });
      const condition = scope(ctx.currentOrganizationId, input.id);
      await ctx.db.transaction(async tx => {
        const [lead] = await tx
          .select({ status: leads.status })
          .from(leads)
          .where(condition)
          .for("update");
        if (!lead) notFound();
        if (lead.status === stages[status]) return;
        await tx
          .update(leads)
          .set({ status: stages[status], stage: stageAliases[status] })
          .where(condition);
        await tx.insert(leadActivities).values({
          leadId: input.id,
          type: "status_change",
          previousStatus: lead.status,
          newStatus: stages[status],
          title: lead.status + " → " + stages[status],
          createdById: ctx.user.id,
          createdByName: ctx.user.name,
        });
      });
      return { success: true };
    }),
  delete: procedure.input(z.object({ id })).mutation(async ({ ctx, input }) => {
    const condition = scope(ctx.currentOrganizationId, input.id);
    await ctx.db.transaction(async tx => {
      const [lead] = await tx
        .select({ id: leads.id })
        .from(leads)
        .where(condition)
        .for("update");
      if (!lead) notFound();
      await tx
        .delete(leadActivities)
        .where(eq(leadActivities.leadId, input.id));
      await tx.delete(leads).where(condition);
    });
    return { success: true };
  }),
  getActivities: leadProcedure
    .input(z.object({ limit: z.number().int().min(1).max(200).default(50) }))
    .query(({ ctx, input }) =>
      ctx.db
        .select()
        .from(leadActivities)
        .where(eq(leadActivities.leadId, input.leadId))
        .orderBy(desc(leadActivities.createdAt), desc(leadActivities.id))
        .limit(input.limit)
    ),
  addActivity: leadProcedure
    .input(
      z.object({
        type: z.enum(["call", "email", "sms", "note", "meeting", "task"]),
        title: z.string().trim().max(255).optional(),
        content: z.string().trim().max(15000).optional(),
        callDuration: z.number().int().min(0).optional(),
        callOutcome: z
          .enum(["answered", "voicemail", "no_answer", "busy", "wrong_number"])
          .optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!input.title && !input.content)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Add a short description.",
        });
      const result = await ctx.db.transaction(async tx => {
        const [updated] = await tx
          .update(leads)
          .set({
            updatedAt: sql`CURRENT_TIMESTAMP`,
            lastContactDate: ["call", "email", "sms", "meeting"].includes(
              input.type
            )
              ? sql`CURRENT_TIMESTAMP`
              : undefined,
          })
          .where(scope(ctx.currentOrganizationId, input.leadId));
        if (!updated.affectedRows) notFound();
        const [entry] = await tx.insert(leadActivities).values({
          ...input,
          createdById: ctx.user.id,
          createdByName: ctx.user.name,
        });
        return entry.insertId;
      });
      // The interaction is already recorded. Never ask staff to log it twice on a scoring failure.
      const score = await updateLeadScore(input.leadId).catch(() => null);
      return { success: true, id: result, score };
    }),
  getScore: leadProcedure.query(async ({ input }) => {
    const score = await calculateLeadScore(input.leadId);
    return { score, color: getScoreColor(score), label: getScoreLabel(score) };
  }),
  recalculateScore: leadProcedure.mutation(async ({ input }) => {
    const score = await updateLeadScore(input.leadId);
    return {
      success: true,
      score,
      color: getScoreColor(score),
      label: getScoreLabel(score),
    };
  }),
  recalculateAllScores: procedure.mutation(async ({ ctx }) => ({
    success: true,
    ...(await recalculateAllLeadScores(ctx.currentOrganizationId)),
  })),
  getAllWithScores: procedure
    .input(
      z.object({
        sortBy: z.enum(["score", "created", "updated"]).default("created"),
        sortOrder: z.enum(["asc", "desc"]).default("desc"),
      })
    )
    .query(({ ctx, input }) => {
      const direction = input.sortOrder === "asc" ? asc : desc;
      return ctx.db
        .select({
          id: leads.id,
          firstName: leads.firstName,
          lastName: leads.lastName,
          email: leads.email,
          phone: leads.phone,
          status: leads.status,
          source: leads.source,
          leadScore: leads.leadScore,
          leadScoreUpdatedAt: leads.leadScoreUpdatedAt,
          createdAt: leads.createdAt,
          updatedAt: leads.updatedAt,
        })
        .from(leads)
        .where(eq(leads.organizationId, ctx.currentOrganizationId))
        .orderBy(
          direction(
            input.sortBy === "score"
              ? leads.leadScore
              : input.sortBy === "updated"
                ? leads.updatedAt
                : leads.createdAt
          )
        );
    }),
});
