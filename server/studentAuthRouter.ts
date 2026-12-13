import { bookingInput, catalog, changeBooking, fillSeats } from "./booking";
import { TRPCError } from "@trpc/server";
import { parse } from "cookie";
import { and, count, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import * as bcrypt from "bcryptjs";
import { getDb } from "./db";
import { waitQueue } from "./waitQueue";
import { evaluateRank } from "./reviewRules";
import type { TrpcContext } from "./_core/context";
import { getSessionCookieOptions } from "./_core/cookies";
import { orgScopedProcedure, publicProcedure, router } from "./_core/trpc";
import {
  beltProgress,
  beltTestRegistrations,
  classEnrollments,
  classes,
  organizations,
  organizationUsers,
  studentAccounts,
  studentAttendance,
  studentMessages,
  students,
  studentTuition,
} from "../drizzle/schema";
import {
  MEMBER_COOKIE,
  SESSION_TTL_SECONDS,
  hasAccess,
  issueMemberToken,
  matchesMemberToken,
  readMemberToken,
} from "./studentIdentity";

const id = z.number().int().positive();
const email = z.string().trim().max(320).email().toLowerCase();
const password = z
  .string()
  .min(10, "Use at least 10 characters.")
  .refine(value => Buffer.byteLength(value) <= 72, "Use a shorter password (72 bytes maximum).");
const unavailable = () =>
  new TRPCError({
    code: "SERVICE_UNAVAILABLE",
    message: "The member service is temporarily unavailable. Please try again.",
  });
const invalid = () =>
  new TRPCError({ code: "UNAUTHORIZED", message: "Sign in to the student portal again." });
const mismatch = () =>
  new TRPCError({ code: "FORBIDDEN", message: "This record is not available to this account." });
const invalidLink = () =>
  new TRPCError({ code: "BAD_REQUEST", message: "This link is invalid or has expired. Request a new link." });
const normalized = (s: string | null | undefined) => s?.trim().toLowerCase();
const schema = {
  id: students.id,
  organizationId: students.organizationId,
  school: organizations.name,
  firstName: students.firstName,
  lastName: students.lastName,
  email: students.email,
  phone: students.phone,
  program: students.program,
  beltRank: students.beltRank,
  status: students.status,
  accountId: studentAccounts.id,
  accountEmail: studentAccounts.email,
  passwordHash: studentAccounts.passwordHash,
  isActive: studentAccounts.isActive,
};
async function database() {
  const db = await getDb();
  if (!db) throw unavailable();
  return db;
}
type Connection = Awaited<ReturnType<typeof database>>;
function memberQuery(db: Connection) {
  return db
    .select(schema)
    .from(students)
    .innerJoin(organizations, eq(students.organizationId, organizations.id))
    .leftJoin(studentAccounts, eq(studentAccounts.studentId, students.id));
}
async function byId(db: Connection, studentId: number) {
  const rows = await memberQuery(db).where(eq(students.id, studentId)).limit(2);
  return rows.length === 1 ? rows[0] : undefined;
}
type Person = NonNullable<Awaited<ReturnType<typeof byId>>>;
function summary(p: Person) {
  return {
    id: p.id,
    school: p.school,
    firstName: p.firstName,
    lastName: p.lastName,
    email: p.accountEmail,
    phone: p.phone,
    program: p.program,
    beltRank: p.beltRank,
    status: p.status,
  };
}

async function getMember(ctx: TrpcContext) {
  const cookie = parse(ctx.req.headers.cookie || "")[MEMBER_COOKIE];
  const claims = readMemberToken(cookie, "session");
  if (!claims) return null;
  const db = await database();
  const person = await byId(db, claims.id);
  if (
    !person ||
    !person.organizationId ||
    !person.accountId ||
    !matchesMemberToken(person, cookie, "session")
  )
    return null;
  return { db, person, orgId: person.organizationId, accountId: person.accountId };
}

const verified = publicProcedure.use(async ({ ctx, next }) => {
  const member = await getMember(ctx);
  if (!member) throw invalid();
  ctx.res.setHeader("Cache-Control", "private, no-store");
  return next({ ctx: { ...ctx, member } });
});
const own = verified.input(z.object({ studentId: id })).use(({ ctx, input, next }) => {
  if (input.studentId !== ctx.member.person.id) throw mismatch();
  return next();
});

function cookieOptions(ctx: TrpcContext) {
  return { ...getSessionCookieOptions(ctx.req), sameSite: "lax" as const, httpOnly: true };
}

// Lightweight per-process control; never store raw emails or secrets in logs.
const windows = new Map<string, { count: number; until: number }>();
function throttle(key: string, max: number, interval: number) {
  const now = Date.now();
  if (windows.size > 8000) for (const [k, v] of windows) if (v.until <= now) windows.delete(k);
  let row = windows.get(key);
  if (!row || row.until <= now) {
    if (windows.size >= 10000 && !row)
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Please try again later." });
    row = { count: 0, until: now + interval };
    windows.set(key, row);
  }
  if (++row.count > max)
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many attempts. Try again later." });
}

function appOrigin() {
  const raw =
    process.env.MEMBER_PORTAL_URL ||
    process.env.VITE_APP_URL ||
    process.env.VITE_FRONTEND_URL ||
    (process.env.RAILWAY_PUBLIC_DOMAIN ? "https://" + process.env.RAILWAY_PUBLIC_DOMAIN : "");
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" && !parsed.username && !parsed.password) return parsed.origin;
  } catch {}
  throw new TRPCError({
    code: "PRECONDITION_FAILED",
    message: "Online account recovery is unavailable. Contact your school.",
  });
}

const requestAccess = publicProcedure.input(z.object({ email })).mutation(async ({ ctx, input }) => {
  throttle("mail:" + ctx.req.ip, 10, 15 * 60_000);
  throttle("link:" + input.email, 3, 15 * 60_000);
  if (!process.env.SENDGRID_API_KEY || !process.env.SENDGRID_FROM_EMAIL) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Online account recovery is unavailable. Contact your school.",
    });
  }
  const origin = appOrigin(),
    db = await database();
  const accounts = await memberQuery(db).where(eq(studentAccounts.email, input.email)).limit(2);
  const rows = accounts.length
    ? accounts
    : await memberQuery(db)
        .where(and(eq(students.email, input.email), isNotNull(students.organizationId)))
        .limit(2);
  // Never pick a child/school on the user's behalf when the address is shared.
  const person = rows.length === 1 ? rows[0] : undefined;
  if (
    person &&
    hasAccess(person, "setup") &&
    normalized(person.accountEmail || person.email) === input.email &&
    (person.accountId || person.status === "Active")
  ) {
    const token = issueMemberToken(person, "setup");
    const link = origin + "/student-reset-password#token=" + encodeURIComponent(token);
    const body =
      "Use this private link within 20 minutes to set your DojoFlow student password. If you did not request this, ignore this email.";
    const { sendEmail } = await import("./services/sendgrid");
    try {
      await sendEmail(
        input.email,
        "Set your student portal password",
        "<p>" + body + '</p><p><a href="' + link + '">Set password</a></p>',
        body + "\n" + link
      );
    } catch {
      throw unavailable();
    }
  }
  return { success: true };
});

const rosterInput = z.object({ studentId: id, classId: id, smsRemindersEnabled: z.boolean().default(false) });
function rosterMutation(enroll: boolean) {
  return orgScopedProcedure.input(rosterInput).mutation(async ({ input, ctx }) => {
    const db = await database(),
      orgId = ctx.currentOrganizationId;
    return db.transaction(async tx => {
      const [membership] = await tx
        .select({ role: organizationUsers.role })
        .from(organizationUsers)
        .where(
          and(
            eq(organizationUsers.userId, ctx.user.id),
            eq(organizationUsers.organizationId, orgId),
            inArray(organizationUsers.role, ["owner", "admin", "staff", "instructor"])
          )
        )
        .limit(1)
        .for("share");
      if (!membership) throw mismatch();
      const [room] = await tx
        .select({ id: classes.id, capacity: classes.capacity, isActive: classes.isActive })
        .from(classes)
        .where(and(eq(classes.id, input.classId), eq(classes.organizationId, orgId)))
        .limit(1)
        .for("update");
      // All earlier reads are locking reads, so our first consistent read sees the
      // last committed roster after the class lock, even with REPEATABLE READ.
      const [student] = await tx
        .select({ id: students.id, status: students.status })
        .from(students)
        .where(and(eq(students.id, input.studentId), eq(students.organizationId, orgId)))
        .limit(1)
        .for("share");
      if (!room || !student) throw mismatch();
      const active = and(eq(classEnrollments.classId, input.classId), eq(classEnrollments.status, "active"));
      const ownEnrollment = and(active, eq(classEnrollments.studentId, input.studentId));
      const [existing] = await tx
        .select({ id: classEnrollments.id })
        .from(classEnrollments)
        .where(ownEnrollment)
        .limit(1);
      const [n] = await tx.select({ count: count() }).from(classEnrollments).where(active);
      if (enroll) {
        if (student.status !== "Active")
          throw new TRPCError({ code: "CONFLICT", message: "Activate the student before enrolling them." });
        if (!room.isActive || existing || n.count >= room.capacity)
          throw new TRPCError({
            code: "CONFLICT",
            message: existing
              ? "Already enrolled."
              : !room.isActive
                ? "This class is inactive."
                : "This class is full.",
          });
        await tx
          .insert(classEnrollments)
          .values({
            classId: room.id,
            studentId: student.id,
            status: "active",
            smsRemindersEnabled: input.smsRemindersEnabled ? 1 : 0,
          });
        await tx
          .delete(waitQueue)
          .where(
            and(
              eq(waitQueue.studentId, student.id),
              eq(waitQueue.classId, room.id),
              eq(waitQueue.organizationId, orgId)
            )
          );
      } else {
        if (!existing)
          throw new TRPCError({ code: "NOT_FOUND", message: "This student is not currently enrolled." });
        await tx
          .update(classEnrollments)
          .set({ status: "cancelled", smsRemindersEnabled: 0 })
          .where(ownEnrollment);
      }
      const [after] = await tx.select({ count: count() }).from(classEnrollments).where(active);
      await tx
        .update(classes)
        .set({ enrolled: after.count })
        .where(and(eq(classes.id, room.id), eq(classes.organizationId, orgId)));
      if (!enroll) await fillSeats(tx, orgId, room.id);
      return { success: true, message: enroll ? "Student enrolled successfully" : "Enrollment removed" };
    });
  });
}

export const studentAuthRouter = router({
  bookingCatalog: verified.query(({ctx:{member:m}})=>catalog(m.db,m.orgId,m.person.id)),
  changeBooking: verified.input(bookingInput).mutation(({ctx:{member:m},input})=>changeBooking(m.db,m.orgId,m.person.id,input)),
  login: publicProcedure
    .input(z.object({ email, password: z.string().min(1).max(256) }))
    .mutation(async ({ ctx, input }) => {
      throttle("login:" + ctx.req.ip, 30, 10 * 60_000);
      throttle("account:" + input.email, 12, 10 * 60_000);
      const db = await database();
      const matches = await memberQuery(db).where(eq(studentAccounts.email, input.email)).limit(2);
      const person = matches.length === 1 ? matches[0] : null;
      if (
        !person ||
        !person.accountId ||
        !person.passwordHash ||
        !hasAccess(person) ||
        !(await bcrypt.compare(input.password, person.passwordHash))
      ) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Email or password not recognized. If this is your first visit, activate your account.",
        });
      }
      const value = issueMemberToken(person, "session");
      await db
        .update(studentAccounts)
        .set({ lastLoginAt: sql`CURRENT_TIMESTAMP` })
        .where(eq(studentAccounts.id, person.accountId));
      ctx.res.cookie(MEMBER_COOKIE, value, { ...cookieOptions(ctx), maxAge: SESSION_TTL_SECONDS * 1000 });
      return { success: true, student: summary(person) };
    }),
  me: publicProcedure.query(async ({ ctx }) => {
    ctx.res.setHeader("Cache-Control", "private, no-store");
    const member = await getMember(ctx);
    return member ? summary(member.person) : null;
  }),
  logout: publicProcedure.mutation(({ ctx }) => {
    ctx.res.clearCookie(MEMBER_COOKIE, cookieOptions(ctx));
    return { success: true };
  }),
  requestPasswordReset: requestAccess,
  register: requestAccess,
  resetPassword: publicProcedure
    .input(z.object({ token: z.string().min(1).max(500), newPassword: password }))
    .mutation(async ({ input, ctx }) => {
      throttle("reset:" + ctx.req.ip, 20, 10 * 60_000);
      const claims = readMemberToken(input.token, "setup");
      if (!claims) throw invalidLink();
      const db = await database();
      const hash = await bcrypt.hash(input.newPassword, 12);
      await db.transaction(async tx => {
        // Serialize activation and consumption of links against the underlying school record.
        const [student] = await tx
          .select({ id: students.id })
          .from(students)
          .where(eq(students.id, claims.id))
          .limit(1)
          .for("update");
        if (!student) throw invalidLink();
        const rows = await tx
          .select(schema)
          .from(students)
          .innerJoin(organizations, eq(organizations.id, students.organizationId))
          .leftJoin(studentAccounts, eq(studentAccounts.studentId, students.id))
          .where(eq(students.id, claims.id))
          .limit(2)
          .for("update");
        const p = rows[0];
        if (rows.length !== 1 || !p || !matchesMemberToken(p, input.token, "setup")) throw invalidLink();
        if (p.accountId) {
          await tx
            .update(studentAccounts)
            .set({ passwordHash: hash, resetToken: null, resetTokenExpiry: null })
            .where(eq(studentAccounts.id, p.accountId));
        } else {
          if (!p.email || p.status !== "Active") throw invalidLink();
          const conflicts = await tx
            .select({ id: studentAccounts.id })
            .from(studentAccounts)
            .where(eq(studentAccounts.email, p.email))
            .limit(1);
          if (conflicts.length) throw invalidLink();
          await tx
            .insert(studentAccounts)
            .values({
              studentId: p.id,
              email: p.email.trim().toLowerCase(),
              passwordHash: hash,
              isActive: 1,
            });
        }
      });
      ctx.res.clearCookie(MEMBER_COOKIE, cookieOptions(ctx));
      return { success: true };
    }),
  changePassword: verified
    .input(z.object({ currentPassword: z.string().min(1).max(256), newPassword: password }))
    .mutation(async ({ ctx, input }) => {
      const { db, person, accountId } = ctx.member;
      throttle("change:" + accountId, 8, 10 * 60_000);
      if (!person.passwordHash || !(await bcrypt.compare(input.currentPassword, person.passwordHash)))
        throw new TRPCError({ code: "BAD_REQUEST", message: "Check your current password." });
      const [result] = await db
        .update(studentAccounts)
        .set({
          passwordHash: await bcrypt.hash(input.newPassword, 12),
          resetToken: null,
          resetTokenExpiry: null,
        })
        .where(and(eq(studentAccounts.id, accountId), eq(studentAccounts.passwordHash, person.passwordHash)));
      if (!result.affectedRows) throw invalid();
      ctx.res.clearCookie(MEMBER_COOKIE, cookieOptions(ctx));
      return { success: true };
    }),
  getDashboardData: own.query(async ({ ctx }) => {
    const { person, orgId, db } = ctx.member;
    const [progress, roster, attendance, unread] = await Promise.all([
      db
        .select({
          currentBelt: beltProgress.currentBelt,
          nextBelt: beltProgress.nextBelt,
          progressPercent: beltProgress.progressPercent,
          qualifiedClasses: beltProgress.qualifiedClasses,
          classesRequired: beltProgress.classesRequired,
          qualifiedAttendance: beltProgress.qualifiedAttendance,
          attendanceRequired: beltProgress.attendanceRequired,
          nextEvaluationDate: beltProgress.nextEvaluationDate,
          isEligible: beltProgress.isEligible,
          lastPromotionDate: beltProgress.lastPromotionDate,
        })
        .from(beltProgress)
        .where(eq(beltProgress.studentId, person.id))
        .limit(1),
      db
        .select({
          id: classes.id,
          name: classes.name,
          dayOfWeek: classes.dayOfWeek,
          time: classes.time,
          startTime: classes.startTime,
          endTime: classes.endTime,
          instructor: classes.instructor,
          room: classes.room,
          startDate: sql<string | null>`DATE_FORMAT(${classes.startDate}, '%Y-%m-%d')`,
          endDate: sql<string | null>`DATE_FORMAT(${classes.endDate}, '%Y-%m-%d')`,
          recurringPattern: classes.recurringPattern,
          duration: classes.duration,
          enrollmentId: classEnrollments.id,
          smsRemindersEnabled: classEnrollments.smsRemindersEnabled,
        })
        .from(classEnrollments)
        .innerJoin(classes, eq(classEnrollments.classId, classes.id))
        .where(
          and(
            eq(classEnrollments.studentId, person.id),
            eq(classEnrollments.status, "active"),
            eq(classes.isActive, 1),
            eq(classes.organizationId, orgId)
          )
        )
        .orderBy(classes.startTime, classes.name),
      db
        .select({
          id: studentAttendance.id,
          className: studentAttendance.className,
          classDate: studentAttendance.classDate,
          status: studentAttendance.status,
          isQualified: studentAttendance.isQualified,
        })
        .from(studentAttendance)
        .where(eq(studentAttendance.studentId, person.id))
        .orderBy(desc(studentAttendance.classDate)),
      db
        .select({ total: count() })
        .from(studentMessages)
        .where(
          and(
            eq(studentMessages.studentId, person.id),
            eq(studentMessages.senderType, "staff"),
            eq(studentMessages.isRead, 0)
          )
        ),
    ]);
    const rules = progress[0] ?? null;
    const review = evaluateRank(attendance, rules);
    const rank =
      rules && review
        ? {
            currentBelt: rules.currentBelt,
            nextBelt: rules.nextBelt,
            classesRequired: rules.classesRequired,
            attendanceRequired: rules.attendanceRequired,
            nextEvaluationDate: rules.nextEvaluationDate,
            progressPercent: Math.min(100, Math.floor((100 * review.qualified) / rules.classesRequired)),
            qualifiedClasses: review.qualified,
            qualifiedAttendance: review.rate,
            isEligible: review.eligible,
          }
        : null;
    return {
      student: summary(person),
      beltProgress: rank,
      enrolledClasses: roster,
      attendanceRecords: attendance.slice(0, 100),
      unread: unread[0]?.total ?? 0,
    };
  }),
  getTuition: own.query(({ ctx }) => {
    const { person, db } = ctx.member;
    return db
      .select({
        id: studentTuition.id,
        dueDate: studentTuition.dueDate,
        status: studentTuition.status,
        amount: studentTuition.amount,
        paidDate: studentTuition.paidDate,
      })
      .from(studentTuition)
      .where(eq(studentTuition.studentId, person.id))
      .orderBy(desc(studentTuition.dueDate))
      .limit(150);
  }),
  getMyBeltTestRegistrations: own.query(({ ctx }) => {
    const { person, db } = ctx.member;
    // Tests lack a tenant key. Only show the member's own history, never a cross-school event catalog.
    return db
      .select({
        id: beltTestRegistrations.id,
        currentBelt: beltTestRegistrations.currentBelt,
        status: beltTestRegistrations.status,
        registeredAt: beltTestRegistrations.registeredAt,
        paymentStatus: beltTestRegistrations.paymentStatus,
      })
      .from(beltTestRegistrations)
      .where(eq(beltTestRegistrations.studentId, person.id))
      .orderBy(desc(beltTestRegistrations.registeredAt))
      .limit(100);
  }),
  getMessages: own.query(({ ctx }) => {
    const { person, db } = ctx.member;
    return db
      .select({
        id: studentMessages.id,
        senderType: studentMessages.senderType,
        senderName: studentMessages.senderName,
        content: studentMessages.content,
        subject: studentMessages.subject,
        isRead: studentMessages.isRead,
        createdAt: studentMessages.createdAt,
        parentMessageId: studentMessages.parentMessageId,
        priority: studentMessages.priority,
      })
      .from(studentMessages)
      .where(eq(studentMessages.studentId, person.id))
      .orderBy(desc(studentMessages.createdAt))
      .limit(250);
  }),
  markAsRead: own.input(z.object({ messageId: id })).mutation(async ({ ctx, input }) => {
    const { db, person } = ctx.member;
    await db
      .update(studentMessages)
      .set({ isRead: 1, readAt: sql`CURRENT_TIMESTAMP` })
      .where(
        and(
          eq(studentMessages.id, input.messageId),
          eq(studentMessages.studentId, person.id),
          eq(studentMessages.senderType, "staff")
        )
      );
    return { success: true };
  }),
  sendMessage: own
    .input(
      z.object({
        subject: z.string().trim().max(150).optional(),
        content: z.string().trim().min(1).max(4000),
        parentMessageId: id.optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { db, person } = ctx.member;
      throttle("message:" + person.id, 40, 10 * 60_000);
      if (input.parentMessageId) {
        const [parent] = await db
          .select({ id: studentMessages.id })
          .from(studentMessages)
          .where(and(eq(studentMessages.id, input.parentMessageId), eq(studentMessages.studentId, person.id)))
          .limit(1);
        if (!parent) throw mismatch();
      }
      const [result] = await db
        .insert(studentMessages)
        .values({
          studentId: person.id,
          senderType: "student",
          senderId: person.id,
          senderName: (person.firstName + " " + person.lastName).slice(0, 255),
          subject: input.subject || null,
          content: input.content,
          parentMessageId: input.parentMessageId || null,
          isRead: 0,
          priority: "normal",
        });
      return { success: true, messageId: result.insertId };
    }),
  setReminder: own
    .input(z.object({ enrollmentId: id, enabled: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const { db, person, orgId } = ctx.member;
      if (input.enabled && !person.phone)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Ask your school to add your mobile number first.",
        });
      const [enrollment] = await db
        .select({ id: classEnrollments.id })
        .from(classEnrollments)
        .innerJoin(classes, eq(classes.id, classEnrollments.classId))
        .where(
          and(
            eq(classEnrollments.studentId, person.id),
            eq(classEnrollments.id, input.enrollmentId),
            eq(classEnrollments.status, "active"),
            eq(classes.organizationId, orgId)
          )
        )
        .limit(1);
      if (!enrollment) throw mismatch();
      await db
        .update(classEnrollments)
        .set({ smsRemindersEnabled: input.enabled ? 1 : 0 })
        .where(and(eq(classEnrollments.id, enrollment.id), eq(classEnrollments.studentId, person.id)));
      return { success: true };
    }),
  enrollInClass: rosterMutation(true),
  unenrollFromClass: rosterMutation(false),
});
