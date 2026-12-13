import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { leads } from "../drizzle/schema";
import { router } from "./_core/trpc";
import { flows, reminders } from "./growthSchema";
import { growthAdmin, growthRead, growthWrite } from "./growthAccess";
import { id, sequenceSteps } from "./growthRules";

function readRule(row: typeof flows.$inferSelect) {
  return { ...row, steps: sequenceSteps.parse(JSON.parse(row.steps)), isActive: row.active };
}
export const automationRouter = router({
  getAll: growthRead.query(async ({ ctx }) =>
    (
      await ctx.growthDb.select().from(flows).where(eq(flows.organizationId, ctx.org)).orderBy(desc(flows.updatedAt))
    ).map(readRule)
  ),
  getById: growthRead.input(z.object({ id })).query(async ({ ctx, input }) => {
    const [record] = await ctx.growthDb
      .select()
      .from(flows)
      .where(and(eq(flows.organizationId, ctx.org), eq(flows.id, input.id)))
      .limit(1);
    if (!record) throw new Error("Follow-up not found.");
    return readRule(record);
  }),
  save: growthAdmin
    .input(
      z.object({
        id: id.optional(),
        revision: id.optional(),
        name: z.string().trim().min(1).max(180),
        steps: sequenceSteps,
        active: z.boolean(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const values = { name: input.name, steps: JSON.stringify(input.steps), active: input.active ? 1 : 0 };
      if (!input.id) {
        const [record] = await ctx.growthDb
          .insert(flows)
          .values({ ...values, createdBy: ctx.user.id, organizationId: ctx.org });
        return { id: record.insertId };
      }
      const [result] = await ctx.growthDb
        .update(flows)
        .set({ ...values, revision: sql`${flows.revision}+1` })
        .where(
          and(eq(flows.organizationId, ctx.org), eq(flows.id, input.id), eq(flows.revision, input.revision ?? -1))
        );
      if (!result.affectedRows) throw new Error("This follow-up has changed. Reload before editing.");
      return { id: input.id };
    }),
  queue: growthRead.query(async ({ ctx }) => {
    return ctx.growthDb
      .select({
        id: reminders.id,
        rule: flows.name,
        label: reminders.label,
        due: reminders.due,
        firstName: leads.firstName,
        lastName: leads.lastName,
        leadId: leads.id,
      })
      .from(reminders)
      .innerJoin(flows, and(eq(flows.id, reminders.sequenceId), eq(flows.organizationId, ctx.org)))
      .innerJoin(leads, and(eq(leads.id, reminders.leadId), eq(leads.organizationId, ctx.org)))
      .where(and(eq(reminders.organizationId, ctx.org), isNull(reminders.doneBy)))
      .orderBy(asc(reminders.due))
      .limit(100);
  }),
  complete: growthWrite.input(z.object({ id })).mutation(async ({ ctx, input }) => {
    const [result] = await ctx.growthDb
      .update(reminders)
      .set({ doneBy: ctx.user.id })
      .where(and(eq(reminders.organizationId, ctx.org), eq(reminders.id, input.id), isNull(reminders.doneBy)));
    if (!result.affectedRows) throw new Error("Task is no longer open.");
    return { success: true };
  }),
});
