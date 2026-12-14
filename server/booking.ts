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
import {
  bookingLimits,
  bookingRules as rules,
  waitQueue as queue,
} from "./waitQueue";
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
const age = z.number().int().min(0).max(125).nullable();
const limitsInput = z
  .object({
    minAge: age,
    maxAge: age,
    program: z.string().trim().max(100),
    belt: z.string().trim().max(100),
    clearTuition: z.boolean(),
  })
  .refine(
    l => l.minAge === null || l.maxAge === null || l.minAge <= l.maxAge,
    "Check the age range."
  );
const limitFields = {
  minAge: bookingLimits.minAge,
  maxAge: bookingLimits.maxAge,
  program: bookingLimits.program,
  belt: bookingLimits.belt,
  clearTuition: bookingLimits.clearTuition,
};
const limitKey = (org: number, c: number) =>
  and(eq(bookingLimits.organizationId, org), eq(bookingLimits.classId, c));
async function limitsFor(db: DB | Tx, org: number, c: number) {
  const [row] = await db
    .select(limitFields)
    .from(bookingLimits)
    .where(limitKey(org, c));
  return row;
}
const memberFields = (day: string) => ({
  status: students.status,
  dob: sql<string | null>`date_format(${students.dateOfBirth},'%Y-%m-%d')`,
  belt: students.beltRank,
  program: students.program,
  pastDue:
    sql<number>`exists(select 1 from student_tuition t where t.studentId=students.id and t.amount>0 and t.paidDate is null and (t.status='overdue' or (t.status='pending' and t.dueDate<${day})))`.mapWith(
      Number
    ),
});
type Member = {
  status: string;
  dob: string | null;
  belt: string | null;
  program: string | null;
  pastDue: number;
};
type Limits = {
  minAge: number | null;
  maxAge: number | null;
  program: string | null;
  belt: string | null;
  clearTuition: number | null;
};
function restriction(m: Member, l: Limits | undefined, day: string) {
  if (m.status !== "Active") return "An active membership is required.";
  if (!l) return null;
  if (l.minAge != null || l.maxAge != null) {
    const dob = m.dob;
    if (
      !dob ||
      dob > day ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dob) ||
      !Number.isFinite(Date.parse(dob)) ||
      new Date(dob).toISOString().slice(0, 10) !== dob
    )
      return "Ask the school to verify your birth date.";
    const years =
      Number(day.slice(0, 4)) -
      Number(dob.slice(0, 4)) -
      Number(day.slice(5) < dob.slice(5));
    if (l.minAge != null && years < l.minAge) return "Minimum age: " + l.minAge;
    if (l.maxAge != null && years > l.maxAge) return "Maximum age: " + l.maxAge;
  }
  if (l.program && l.program.toLowerCase() !== m.program?.trim().toLowerCase())
    return "Program required: " + l.program;
  if (l.belt && l.belt.toLowerCase() !== m.belt?.trim().toLowerCase())
    return "Belt required: " + l.belt;
  if (l.clearTuition && m.pastDue)
    return "Contact the school about your tuition balance.";
  return null;
}
export const bookingSetting = schoolReader
  .input(classKey)
  .query(async ({ ctx, input }) => {
    const { db, org, canManage } = ctx.access;
    const [rule] = await db
      .select()
      .from(rules)
      .where(ruleKey(org, input.classId));
    return {
      enabled: !!rule?.enabled,
      canManage,
      limits: await limitsFor(db, org, input.classId),
    };
  });
export const setBooking = schoolManager
  .input(
    classKey.extend({ enabled: z.boolean(), limits: limitsInput.optional() })
  )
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
        const [prior] = await tx
          .select()
          .from(rules)
          .where(ruleKey(org, course.id));
        const [queued] = await tx
          .select({ id: queue.id })
          .from(queue)
          .where(queueKey(org, course.id))
          .limit(1);
        if (queued && !prior?.enabled)
          fail(
            "Resolve the existing waitlist before enabling automatic admission."
          );
      }
      if (input.limits) {
        const values = {
          ...input.limits,
          clearTuition: Number(input.limits.clearTuition),
        };
        await tx
          .insert(bookingLimits)
          .values({ ...values, classId: course.id, organizationId: org })
          .onDuplicateKeyUpdate({ set: values });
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
  const [member] = await db
    .select(memberFields(day))
    .from(students)
    .where(and(eq(students.id, student), eq(students.organizationId, org)));
  if (!member) return [];
  const rows = await db
    .select({
      ...fields,
      limits: limitFields,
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
    .leftJoin(
      bookingLimits,
      and(
        eq(bookingLimits.classId, classes.id),
        eq(bookingLimits.organizationId, org)
      )
    )
    .where(scope(org))
    .orderBy(classes.name);
  return rows
    .filter(r => openSeries(r, day))
    .map(({ taken, limits, ...r }) => ({
      restriction: restriction(member, limits ?? undefined, day),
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
  await tx.insert(seats).values({
    studentId,
    classId: course.id,
    status: "active",
    smsRemindersEnabled: 0,
  });
  await tx.insert(studentMessages).values({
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
  const day = await today(tx, org);
  if (!course || !openSeries(course, day)) return 0;
  const taken = await recount(tx, org, c);
  if (taken >= course.capacity) return 0;
  const limits = await limitsFor(tx, org, c);
  const candidates = await tx
    .select({ id: queue.id, student: queue.studentId, ...memberFields(day) })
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
    .for("update");
  const next = candidates
    .filter(row => !restriction(row, limits, day))
    .slice(0, course.capacity - taken);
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
    const day = await today(tx, org);
    const [member] = await tx
      .select(memberFields(day))
      .from(students)
      .where(and(eq(students.id, student), eq(students.organizationId, org)))
      .for("share");
    const [rule] = await tx.select().from(rules).where(ruleKey(org, c));
    if (!member || !rule?.enabled || !openSeries(course, day))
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
    const reason = restriction(member, await limitsFor(tx, org, c), day);
    if (reason) fail(reason);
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
