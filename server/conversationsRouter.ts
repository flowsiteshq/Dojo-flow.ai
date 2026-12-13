import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { studentAccounts, studentMessages, students } from "../drizzle/schema";
import { router } from "./_core/trpc";
import { growthRead, growthWrite } from "./growthAccess";
import { id } from "./growthRules";
import type { getDb } from "./db";

async function student(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, org: number, studentId: number) {
  const [record] = await db
    .select({
      id: students.id,
      firstName: students.firstName,
      lastName: students.lastName,
      active: studentAccounts.isActive,
    })
    .from(students)
    .leftJoin(studentAccounts, eq(studentAccounts.studentId, students.id))
    .where(and(eq(students.id, studentId), eq(students.organizationId, org)))
    .limit(1);
  if (!record) throw new Error("This student is not in your school.");
  return record;
}
// Only the student portal is a real in-app channel. Never read Kai's unrelated
// conversations table, label an insert as an SMS, or mark staff posts as read.
export const conversationsRouter = router({
  getAll: growthRead.query(async ({ ctx }) => {
    const recent = ctx.growthDb
      .select({
        sid: students.id,
        last: sql<number>`max(${studentMessages.id})`.as("lastId"),
        unread:
          sql<number>`sum(case when ${studentMessages.isRead}=0 and ${studentMessages.senderType}='student' then 1 else 0 end)`
            .mapWith(Number)
            .as("unread"),
      })
      .from(students)
      .innerJoin(studentMessages, eq(studentMessages.studentId, students.id))
      .where(eq(students.organizationId, ctx.org))
      .groupBy(students.id)
      .as("recent");
    return ctx.growthDb
      .select({
        id: students.id,
        firstName: students.firstName,
        lastName: students.lastName,
        unread: recent.unread,
        preview: sql<string>`substring(${studentMessages.content},1,100)`,
        createdAt: studentMessages.createdAt,
      })
      .from(recent)
      .innerJoin(students, and(eq(students.id, recent.sid), eq(students.organizationId, ctx.org)))
      .innerJoin(studentMessages, and(eq(studentMessages.id, recent.last), eq(studentMessages.studentId, students.id)))
      .orderBy(desc(studentMessages.createdAt), desc(studentMessages.id));
  }),
  contacts: growthRead.query(({ ctx }) =>
    ctx.growthDb
      .selectDistinct({ id: students.id, firstName: students.firstName, lastName: students.lastName })
      .from(students)
      .innerJoin(studentAccounts, and(eq(studentAccounts.studentId, students.id), eq(studentAccounts.isActive, 1)))
      .where(eq(students.organizationId, ctx.org))
      .orderBy(asc(students.firstName), asc(students.lastName))
  ),
  getById: growthRead.input(z.object({ id })).query(async ({ ctx, input }) => {
    const participant = await student(ctx.growthDb, ctx.org, input.id);
    const messages = await ctx.growthDb
      .select({
        id: studentMessages.id,
        senderType: studentMessages.senderType,
        senderName: studentMessages.senderName,
        subject: studentMessages.subject,
        content: studentMessages.content,
        createdAt: studentMessages.createdAt,
        isRead: studentMessages.isRead,
      })
      .from(studentMessages)
      .where(eq(studentMessages.studentId, participant.id))
      .orderBy(desc(studentMessages.id))
      .limit(100);
    return { ...participant, messages: messages.reverse() };
  }),
  markAsRead: growthWrite.input(z.object({ id, through: id })).mutation(async ({ ctx, input }) => {
    await student(ctx.growthDb, ctx.org, input.id);
    await ctx.growthDb
      .update(studentMessages)
      .set({ isRead: 1, readAt: sql`CURRENT_TIMESTAMP` })
      .where(
        and(
          eq(studentMessages.studentId, input.id),
          eq(studentMessages.senderType, "student"),
          eq(studentMessages.isRead, 0),
          sql`${studentMessages.id} <= ${input.through}`
        )
      );
    return { success: true };
  }),
  sendMessage: growthWrite
    .input(
      z.object({
        id,
        subject: z.string().trim().max(200).optional(),
        content: z.string().trim().min(1).max(4000),
        parentMessageId: id.optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const recipient = await student(ctx.growthDb, ctx.org, input.id);
      if (recipient.active !== 1) throw new Error("This student does not have an active portal account.");
      if (input.parentMessageId) {
        const [parent] = await ctx.growthDb
          .select({ id: studentMessages.id })
          .from(studentMessages)
          .where(and(eq(studentMessages.studentId, input.id), eq(studentMessages.id, input.parentMessageId)))
          .limit(1);
        if (!parent) throw new Error("Original message not found.");
      }
      const [record] = await ctx.growthDb
        .insert(studentMessages)
        .values({
          studentId: input.id,
          senderType: "staff",
          senderId: ctx.user.id,
          senderName: (ctx.user.name || "School team").slice(0, 255),
          subject: input.subject || "School message",
          content: input.content,
          parentMessageId: input.parentMessageId || null,
          isRead: 0,
        });
      return { id: record.insertId };
    }),
});
