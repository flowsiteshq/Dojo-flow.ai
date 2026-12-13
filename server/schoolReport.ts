import { z } from "zod";
import { and, count, eq, gte, lt, ne, or, isNull, sql } from "drizzle-orm";
import {
  leads,
  studentAttendance,
  studentTuition,
  students,
} from "../drizzle/schema";
import { schoolReader } from "./schoolManagement";

// Aggregate only. The period refers to UTC date keys; the client labels the basis explicitly.
export const schoolReport = schoolReader
  .input(
    z.object({ days: z.union([z.literal(7), z.literal(30), z.literal(90)]) })
  )
  .query(async ({ ctx, input }) => {
    const { db, org, canManage } = ctx.access;
    const end = new Date();
    end.setUTCHours(0, 0, 0, 0);
    const date = (offset: number) =>
      new Date(end.getTime() + offset * 86400000).toISOString().slice(0, 10);
    const start = date(1 - input.days),
      until = date(1);
    const attendanceDay = sql<string>`date_format(${studentAttendance.classDate},'%Y-%m-%d')`;
    const enrolledDay = sql<string>`date_format(${students.createdAt},'%Y-%m-%d')`;
    const leadsDay = sql<string>`date_format(${leads.createdAt},'%Y-%m-%d')`;
    // Failed sources must remain unavailable, not appear as zero.
    const safe = async <T>(query: PromiseLike<T>) => {
      try {
        return await query;
      } catch {
        return null;
      }
    };
    const [attendance, joined, prospects, tuition] = await Promise.all([
      safe(
        db
          .select({
            day: attendanceDay,
            status: studentAttendance.status,
            n: count(),
          })
          .from(studentAttendance)
          .innerJoin(students, eq(students.id, studentAttendance.studentId))
          .where(
            and(
              eq(students.organizationId, org),
              gte(studentAttendance.classDate, start),
              lt(studentAttendance.classDate, until)
            )
          )
          .groupBy(attendanceDay, studentAttendance.status)
      ),
      safe(
        db
          .select({ day: enrolledDay, n: count() })
          .from(students)
          .where(
            and(
              eq(students.organizationId, org),
              gte(students.createdAt, start),
              lt(students.createdAt, until)
            )
          )
          .groupBy(enrolledDay)
      ),
      safe(
        db
          .select({ day: leadsDay, n: count() })
          .from(leads)
          .where(
            and(
              eq(leads.organizationId, org),
              gte(leads.createdAt, start),
              lt(leads.createdAt, until),
              or(
                isNull(leads.source),
                ne(leads.source, "Fictitious - Lead Orbit Test")
              )
            )
          )
          .groupBy(leadsDay)
      ),
      canManage
        ? safe(
            db
              .select({ n: count() })
              .from(studentTuition)
              .innerJoin(students, eq(students.id, studentTuition.studentId))
              .where(
                and(
                  eq(students.organizationId, org),
                  eq(studentTuition.status, "paid"),
                  gte(studentTuition.paidDate, start),
                  lt(studentTuition.paidDate, until)
                )
              )
          )
        : null,
    ]);
    const totals = (rows: typeof joined) =>
      new Map((rows || []).map(v => [v.day, Number(v.n)]));
    const newMembers = totals(joined),
      newLeads = totals(prospects);
    const statuses = new Map(
      (attendance || []).map(r => [r.day + ":" + r.status, Number(r.n)])
    );
    return {
      start,
      end: date(0),
      canManage,
      paid: tuition ? Number(tuition[0]?.n ?? 0) : null,
      available: {
        attendance: attendance !== null,
        members: joined !== null,
        leads: prospects !== null,
      },
      days: Array.from({ length: input.days }, (_, i) => {
        const day = date(1 - input.days + i);
        return {
          day,
          members: joined ? (newMembers.get(day) ?? 0) : null,
          leads: prospects ? (newLeads.get(day) ?? 0) : null,
          attended: attendance ? (statuses.get(day + ":attended") ?? 0) : null,
          missed: attendance ? (statuses.get(day + ":missed") ?? 0) : null,
          excused: attendance ? (statuses.get(day + ":excused") ?? 0) : null,
        };
      }),
    };
  });
