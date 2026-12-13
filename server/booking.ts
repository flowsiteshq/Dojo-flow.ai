import { TRPCError } from "@trpc/server";
import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import {
  classes,
  students,
  classEnrollments as seats,
  organizations,
  studentMessages,
} from "../drizzle/schema";
import { bookingRules as rules, waitQueue as queue } from "./waitQueue";
import type { TrpcContext } from "./_core/context";
import { schoolManager, schoolReader } from "./schoolManagement";
import { schoolDate } from "./kaiOverview";

type DB = NonNullable<TrpcContext["db"]>;
type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
const id = z.number().int().positive();
const classKey = z.object({ classId: id });
const ruleKey = (org: number, c: number) =>
  and(eq(rules.organizationId, org), eq(rules.classId, c));
const queueKey = (org: number, c: number) =>
  and(eq(queue.organizationId, org), eq(queue.classId, c));
const active = (c: number) =>
  and(eq(seats.classId, c), eq(seats.status, "active"));
const fail = (message: string): never => {
  throw new TRPCError({ code: "CONFLICT", message });
};
const fields = {
  id: classes.id,
  name: classes.name,
  time: classes.time,
  startTime: classes.startTime,
  dayOfWeek: classes.dayOfWeek,
  recurringPattern: classes.recurringPattern,
  room: classes.room,
  capacity: classes.capacity,
  startDate: sql<string | null>`date_format(${classes.startDate},'%Y-%m-%d')`,
  end: sql<string | null>`date_format(${classes.endDate},'%Y-%m-%d')`,
};
const scope = (org: number) =>
  and(eq(classes.organizationId, org), eq(classes.isActive, 1));
async function today(db: DB | Tx, org: number) {
  const [school] = await db
    .select({ tz: organizations.timezone })
    .from(organizations)
    .where(eq(organizations.id, org));
  return schoolDate(new Date(), school?.tz || "UTC");
}
async function lock(tx: Tx, org: number, c: number) {
  const [course] = await tx
    .select(fields)
    .from(classes)
    .where(and(scope(org), eq(classes.id, c)))
    .for("update");
  if (!course) return fail("Class unavailable.");
  return course;
}
type Course = Awaited<ReturnType<typeof lock>>;
export function openSeries(
  course: Pick<Course, "recurringPattern" | "end">,
  day: string
) {
  return (
    !!course.recurringPattern &&
    course.recurringPattern !== "one_time" &&
    (!course.end || course.end >= day)
  );
}
export const bookingSetting = schoolReader
  .input(classKey)
  .query(async ({ ctx, input }) => {
    const { db, org, canManage } = ctx.access;
    const [rule] = await db
      .select()
      .from(rules)
      .where(ruleKey(org, input.classId));
    return { enabled: !!rule?.enabled, canManage };
  });
export const setBooking = schoolManager
  .input(classKey.extend({ enabled: z.boolean() }))
  .mutation(async ({ ctx, input }) => {
    const { db, org } = ctx.access;
    return db.transaction(async tx => {
      const course = await lock(tx, org, input.classId);
      const values = { enabled: Number(input.enabled), staffId: ctx.user.id };
      if (input.enabled) {
        if (!openSeries(course, await today(tx, org)))
          fail(
            "Only current or upcoming recurring classes can open for booking."
          );
        const [queued] = await tx
          .select({ id: queue.id })
          .from(queue)
          .where(queueKey(org, course.id))
          .limit(1);
        if (queued)
          fail(
            "Resolve the existing waitlist before enabling automatic admission."
          );
      }
      await tx
        .insert(rules)
        .values({ ...values, classId: course.id, organizationId: org })
        .onDuplicateKeyUpdate({ set: values });
      return { enabled: input.enabled };
    });
  });

export async function catalog(db: DB, org: number, student: number) {
  const day = await today(db, org);
  const rows = await db
    .select({
      ...fields,
      booked: sql<
        number | null
      >`(select min(e.id) from class_enrollments e where e.classId=${classes.id} and e.studentId=${student} and e.status='active')`,
      waiting: sql<
        number | null
      >`(select min(w.id) from class_wait_queue w where w.classId=${classes.id} and w.studentId=${student} and w.organizationId=${org})`,
      taken:
        sql<number>`(select count(*) from class_enrollments e where e.classId=${classes.id} and e.status='active')`.mapWith(
          Number
        ),
    })
    .from(classes)
    .innerJoin(
      rules,
      and(
        eq(classes.id, rules.classId),
        eq(rules.organizationId, org),
        eq(rules.enabled, 1)
      )
    )
    .where(scope(org))
    .orderBy(classes.name);
  return rows
    .filter(r => openSeries(r, day))
    .map(({ taken, ...r }) => ({
      ...r,
      available: Math.max(0, r.capacity - taken),
    }));
}

async function enroll(
  tx: Tx,
  course: Course,
  studentId: number,
  staffId: number,
  promoted: boolean
) {
  await tx
    .insert(seats)
    .values({
      studentId,
      classId: course.id,
      status: "active",
      smsRemindersEnabled: 0,
    });
  await tx
    .insert(studentMessages)
    .values({
      studentId,
      senderType: "staff",
      senderId: staffId,
      senderName: "Class scheduling",
      subject: promoted ? "Your waitlist spot opened" : "Enrollment confirmed",
      content: `You’re enrolled in ${course.name}. Check Schedule for meeting times.`,
    });
}
async function recount(tx: Tx, org: number, c: number) {
  const [row] = await tx.select({ n: count() }).from(seats).where(active(c));
  await tx
    .update(classes)
    .set({ enrolled: row.n })
    .where(and(eq(classes.organizationId, org), eq(classes.id, c)));
  return row.n;
}
// Call only inside the roster transaction, after acquiring the class lock.
export async function fillSeats(tx: Tx, org: number, c: number) {
  const [rule] = await tx.select().from(rules).where(ruleKey(org, c));
  if (!rule?.enabled) return 0;
  const [course] = await tx
    .select(fields)
    .from(classes)
    .where(and(scope(org), eq(classes.id, c)));
  if (!course || !openSeries(course, await today(tx, org))) return 0;
  const taken = await recount(tx, org, c);
  if (taken >= course.capacity) return 0;
  const next = await tx
    .select({ id: queue.id, student: queue.studentId })
    .from(queue)
    .innerJoin(
      students,
      and(
        eq(students.id, queue.studentId),
        eq(students.organizationId, org),
        eq(students.status, "Active")
      )
    )
    .leftJoin(seats, and(eq(seats.studentId, queue.studentId), active(c)))
    .where(and(queueKey(org, c), isNull(seats.id)))
    .orderBy(asc(queue.id))
    .limit(course.capacity - taken)
    .for("update");
  for (const row of next) {
    await enroll(tx, course, row.student, rule.staffId, true);
    await tx.delete(queue).where(and(queueKey(org, c), eq(queue.id, row.id)));
  }
  if (next.length) await recount(tx, org, c);
  return next.length;
}
export const bookingInput = z.discriminatedUnion("action", [
  classKey.extend({ action: z.literal("book") }),
  classKey.extend({ action: z.literal("wait") }),
  classKey.extend({ action: z.literal("cancel"), record: id }),
  classKey.extend({ action: z.literal("leave"), record: id }),
]);
export async function changeBooking(
  db: DB,
  org: number,
  student: number,
  input: z.infer<typeof bookingInput>
) {
  return db.transaction(async tx => {
    const c = input.classId,
      course = await lock(tx, org, c);
    const [member] = await tx
      .select({ status: students.status })
      .from(students)
      .where(and(eq(students.id, student), eq(students.organizationId, org)))
      .for("share");
    const [rule] = await tx.select().from(rules).where(ruleKey(org, c));
    if (!member || !rule?.enabled || !openSeries(course, await today(tx, org)))
      return fail("Online booking is closed. Contact the school.");
    const mine = and(active(c), eq(seats.studentId, student));
    if (input.action === "cancel") {
      const [result] = await tx
        .update(seats)
        .set({ status: "cancelled", smsRemindersEnabled: 0 })
        .where(and(mine, eq(seats.id, input.record)));
      if (!result.affectedRows)
        fail("Enrollment changed. Refresh your schedule.");
      await fillSeats(tx, org, c);
      return "Enrollment cancelled.";
    }
    const queued = and(queueKey(org, c), eq(queue.studentId, student));
    if (input.action === "leave") {
      const [result] = await tx
        .delete(queue)
        .where(and(queued, eq(queue.id, input.record)));
      if (!result.affectedRows)
        fail("Your waitlist status changed. Check your schedule.");
      return "Left the waitlist.";
    }
    if (member.status !== "Active") fail("An active membership is required.");
    const [existing] = await tx
      .select({ id: seats.id })
      .from(seats)
      .where(mine)
      .limit(1);
    const [waiting] = await tx
      .select({ id: queue.id })
      .from(queue)
      .where(queued)
      .limit(1);
    if (existing || waiting) fail("You are already enrolled or waitlisted.");
    const [row] = await tx.select({ n: count() }).from(seats).where(active(c));
    if (input.action === "wait") {
      if (row.n < course.capacity)
        fail("A seat opened. Choose Enroll instead.");
      await tx
        .insert(queue)
        .values({ classId: c, studentId: student, organizationId: org });
      return "Joined the waitlist.";
    }
    if (row.n >= course.capacity)
      fail("Class filled. Join the waitlist instead.");
    await enroll(tx, course, student, rule.staffId, false);
    await recount(tx, org, c);
    return "Enrollment confirmed.";
  });
}
