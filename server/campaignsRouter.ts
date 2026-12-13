import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { leads, locations, studentAccounts, studentMessages, students } from "../drizzle/schema";
import { router } from "./_core/trpc";
import { broadcasts } from "./growthSchema";
import { growthAdmin, growthRead, growthWrite } from "./growthAccess";
import { audienceStamp, campaignFields, id } from "./growthRules";
import type { getDb } from "./db";

type DB = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Campaign = typeof broadcasts.$inferSelect;

async function audience(db: Pick<DB, "selectDistinct">, org: number, program: string | null) {
  const rows = await db
    .selectDistinct({ id: students.id })
    .from(students)
    .innerJoin(studentAccounts, and(eq(studentAccounts.studentId, students.id), eq(studentAccounts.isActive, 1)))
    .where(
      and(
        eq(students.organizationId, org),
        eq(students.status, "Active"),
        program ? eq(students.program, program) : undefined
      )
    );
  return rows.map(s => s.id);
}
async function getCampaign(db: Pick<DB, "select">, org: number, campaignId: number): Promise<Campaign> {
  const [row] = await db
    .select()
    .from(broadcasts)
    .where(and(eq(broadcasts.organizationId, org), eq(broadcasts.id, campaignId)))
    .limit(1);
  if (!row) throw new Error("Campaign not found in this school.");
  return row;
}
export const campaignsRouter = router({
  overview: growthRead.query(async ({ ctx }) => {
    const db = ctx.growthDb;
    const [channels, programs, sites, areas] = await Promise.all([
      db
        .select({ source: leads.source, status: leads.status, count: sql<number>`count(*)`.mapWith(Number) })
        .from(leads)
        .where(eq(leads.organizationId, ctx.org))
        .groupBy(leads.source, leads.status),
      db
        .select({ name: students.program, count: sql<number>`count(*)`.mapWith(Number) })
        .from(students)
        .where(and(eq(students.organizationId, ctx.org), eq(students.status, "Active")))
        .groupBy(students.program),
      db
        .select({ id: locations.id, name: locations.name })
        .from(locations)
        .where(and(eq(locations.organizationId, ctx.org), eq(locations.isActive, 1)))
        .orderBy(asc(locations.name)),
      db
        .select({ zip: students.zipCode, count: sql<number>`count(*)`.mapWith(Number) })
        .from(students)
        .where(and(eq(students.organizationId, ctx.org), eq(students.status, "Active")))
        .groupBy(students.zipCode)
        .orderBy(desc(sql`count(*)`))
        .limit(12),
    ]);
    return { org: ctx.org, role: ctx.growthRole, channels, programs, sites, areas };
  }),
  getAll: growthRead.query(async ({ ctx }) =>
    ctx.growthDb
      .select()
      .from(broadcasts)
      .where(eq(broadcasts.organizationId, ctx.org))
      .orderBy(desc(broadcasts.updatedAt))
  ),
  getById: growthRead.input(z.object({ id })).query(async ({ ctx, input }) => {
    const campaign = await getCampaign(ctx.growthDb, ctx.org, input.id);
    if (campaign.channel !== "portal" || campaign.state !== "draft") return { ...campaign, preview: null };
    const list = await audience(ctx.growthDb, ctx.org, campaign.program);
    return { ...campaign, preview: { count: list.length, stamp: audienceStamp(list, campaign.revision, campaign.id) } };
  }),
  save: growthWrite.input(campaignFields).mutation(async ({ ctx, input }) => {
    const values = {
      name: input.name,
      subject: input.subject,
      message: input.message,
      program: (input.audience === "students" && input.program) || null,
      channel: input.channel,
      audience: input.audience,
    };
    if (!input.id) {
      const [record] = await ctx.growthDb
        .insert(broadcasts)
        .values({ ...values, createdBy: ctx.user.id, organizationId: ctx.org });
      return { id: record.insertId };
    }
    const [result] = await ctx.growthDb
      .update(broadcasts)
      .set({ ...values, revision: sql`${broadcasts.revision}+1` })
      .where(
        and(
          eq(broadcasts.organizationId, ctx.org),
          eq(broadcasts.id, input.id),
          eq(broadcasts.revision, input.revision!),
          eq(broadcasts.state, "draft")
        )
      );
    if (!result.affectedRows) throw new Error("This draft changed or was published. Reload before editing.");
    return { id: input.id };
  }),
  publish: growthAdmin.input(z.object({ id, stamp: z.string().length(64) })).mutation(async ({ ctx, input }) => {
    return ctx.growthDb.transaction(async tx => {
      const campaign = await getCampaign(tx, ctx.org, input.id);
      if (campaign.channel !== "portal" || campaign.state !== "draft") throw new Error("Select a portal draft.");
      const list = await audience(tx, ctx.org, campaign.program);
      if (!list.length || input.stamp !== audienceStamp(list, campaign.revision, campaign.id))
        throw new Error("Audience or message changed. Refresh and review before publishing.");
      const [result] = await tx
        .update(broadcasts)
        .set({ state: "published", recipients: list.length })
        .where(
          and(
            eq(broadcasts.organizationId, ctx.org),
            eq(broadcasts.id, campaign.id),
            eq(broadcasts.state, "draft"),
            eq(broadcasts.revision, campaign.revision)
          )
        );
      if (!result.affectedRows) throw new Error("This announcement changed or has already been published.");
      for (let i = 0; i < list.length; i += 100) {
        await tx
          .insert(studentMessages)
          .values(
            list
              .slice(i, i + 100)
              .map(studentId => ({
                studentId,
                senderId: ctx.user.id,
                senderType: "staff" as const,
                senderName: (ctx.user.name || "School team").slice(0, 255),
                subject: campaign.subject,
                content: campaign.message,
                isRead: 0,
              }))
          );
      }
      return { count: list.length };
    });
  }),
});
