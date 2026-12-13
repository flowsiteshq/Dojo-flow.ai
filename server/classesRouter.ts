import { fillSeats } from "./booking";
import { orgScopedProcedure, router } from "./_core/trpc";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, sql, getTableColumns } from "drizzle-orm";
import {
  classes,
  classEnrollments,
  floorPlans,
  locations,
  students,
  teamMembers,
} from "../drizzle/schema";

const id = z.number().int().positive();
const clock = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a valid time");
const classFields = z.object({
  name: z.string().trim().min(1).max(255),
  dayOfWeek: z.string().trim().min(1).max(160),
  time: z.string().trim().min(1).max(50),
  startTime: clock.nullish(),
  endTime: clock.nullish(),
  capacity: z.number().int().positive().max(10000),
  instructor: z.string().trim().max(255).nullish(),
  instructorId: id.nullish(),
  program: z.string().trim().max(255).nullish(),
  level: z.string().trim().max(50).nullish(),
  room: z.string().trim().max(100).nullish(),
  locationId: id.nullish(),
  floorPlanId: id.nullish(),
  startDate: z.coerce.date().nullish(),
  endDate: z.coerce.date().nullish(),
  duration: z.number().int().positive().max(1440).optional(),
  recurringPattern: z
    .enum(["weekly", "biweekly", "monthly", "one_time"])
    .optional(),
  notes: z.string().trim().max(10000).nullish(),
});
const classProcedure = orgScopedProcedure.use(({ ctx, next }) => {
  if (!ctx.db)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Database unavailable",
    });
  return next({ ctx: { ...ctx, db: ctx.db } });
});
function invalid(message: string): never {
  throw new TRPCError({ code: "BAD_REQUEST", message });
}
function missing(): never {
  throw new TRPCError({ code: "NOT_FOUND", message: "Class not found" });
}
const active = (org: number) =>
  and(eq(classes.organizationId, org), eq(classes.isActive, 1));
// Count active registrations, not a client-supplied or potentially stale counter.
const enrollmentCount = sql`(SELECT COUNT(*) FROM ${classEnrollments} INNER JOIN ${students}
  ON ${students.id} = ${classEnrollments.studentId} WHERE ${classEnrollments.classId} = ${classes.id}
  AND ${students.organizationId} = ${classes.organizationId} AND ${classEnrollments.status} = 'active')`;
// Keep references qualified inside the correlated query in a single-table SELECT.
const enrolled = sql<number>`${enrollmentCount}`.mapWith(Number);
const fields = { ...getTableColumns(classes), enrolled };

type Db = NonNullable<Awaited<ReturnType<typeof import("./db").getDb>>>;
async function prepare(
  db: Pick<Db, "select">,
  org: number,
  input: Partial<z.infer<typeof classFields>>,
  current?: typeof classes.$inferSelect
) {
  const changes = { ...input };
  if (input.instructorId) {
    const [person] = await db
      .select({ name: teamMembers.name })
      .from(teamMembers)
      .where(
        and(
          eq(teamMembers.id, input.instructorId),
          eq(teamMembers.organizationId, org),
          eq(teamMembers.isActive, 1)
        )
      );
    if (!person) invalid("Select an active instructor in this school.");
    changes.instructor = person.name;
  }
  const planId =
    input.floorPlanId === undefined ? current?.floorPlanId : input.floorPlanId;
  if (planId) {
    const [plan] = await db
      .select({ locationId: locations.id })
      .from(floorPlans)
      .innerJoin(locations, eq(floorPlans.locationId, locations.id))
      .where(
        and(
          eq(floorPlans.id, planId),
          eq(locations.organizationId, org),
          eq(floorPlans.isActive, 1)
        )
      );
    if (!plan || (input.locationId && input.locationId !== plan.locationId))
      invalid("Choose a room at this school.");
    changes.locationId = plan.locationId;
  } else if (input.locationId) {
    const [location] = await db
      .select({ id: locations.id })
      .from(locations)
      .where(
        and(
          eq(locations.id, input.locationId),
          eq(locations.organizationId, org)
        )
      );
    if (!location) invalid("Choose a location at this school.");
  }
  if (input.startTime !== undefined || input.endTime !== undefined) {
    const start =
      input.startTime === undefined ? current?.startTime : input.startTime;
    const end = input.endTime === undefined ? current?.endTime : input.endTime;
    if (!start || !end || start >= end)
      invalid("End time must be after start time.");
    const minutes = (v: string) =>
      Number(v.slice(0, 2)) * 60 + Number(v.slice(3));
    changes.duration = minutes(end) - minutes(start);
    const label = (v: string) =>
      (Number(v.slice(0, 2)) % 12 || 12) +
      v.slice(2, 5) +
      (v < "12" ? " AM" : " PM");
    changes.time = label(start) + " - " + label(end);
  }
  return changes;
}

export const classesRouter = router({
  getAll: classProcedure.query(({ ctx }) =>
    ctx.db
      .select(fields)
      .from(classes)
      .where(active(ctx.currentOrganizationId))
      .orderBy(classes.dayOfWeek, classes.startTime)
  ),
  getByLocation: classProcedure
    .input(z.object({ locationId: id }))
    .query(({ ctx, input }) =>
      ctx.db
        .select(fields)
        .from(classes)
        .where(
          and(
            active(ctx.currentOrganizationId),
            eq(classes.locationId, input.locationId)
          )
        )
        .orderBy(classes.dayOfWeek, classes.startTime)
    ),
  getByDay: classProcedure
    .input(
      z.object({
        dayOfWeek: z.string().trim().min(1),
        locationId: id.optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const data = await ctx.db
        .select(fields)
        .from(classes)
        .where(
          and(
            active(ctx.currentOrganizationId),
            input.locationId
              ? eq(classes.locationId, input.locationId)
              : undefined
          )
        )
        .orderBy(classes.startTime);
      const day = input.dayOfWeek.slice(0, 3).toLowerCase();
      return data.filter(c =>
        c.dayOfWeek
          ?.toLowerCase()
          .split(/[^a-z]+/)
          .some(d => d.slice(0, 3) === day)
      );
    }),
  getAvailableTimes: classProcedure
    .input(
      z.object({ locationId: id.optional(), program: z.string().optional() })
    )
    .query(async ({ ctx, input }) => {
      const data = await ctx.db
        .select({
          id: classes.id,
          name: classes.name,
          dayOfWeek: classes.dayOfWeek,
          time: classes.time,
          program: classes.program,
          level: classes.level,
          instructor: classes.instructor,
          capacity: classes.capacity,
          enrolled,
        })
        .from(classes)
        .where(
          and(
            active(ctx.currentOrganizationId),
            input.locationId
              ? eq(classes.locationId, input.locationId)
              : undefined,
            input.program ? eq(classes.program, input.program) : undefined
          )
        )
        .orderBy(classes.dayOfWeek, classes.startTime);
      return data
        .filter(c => c.capacity > c.enrolled)
        .map(c => ({ ...c, availableSpots: c.capacity - c.enrolled }));
    }),
  forStudent: classProcedure
    .input(z.object({ studentId: id }))
    .query(({ ctx, input }) =>
      ctx.db
        .select({
          id: classes.id,
          name: classes.name,
          dayOfWeek: classes.dayOfWeek,
          time: classes.time,
          instructor: classes.instructor,
          room: classes.room,
        })
        .from(classEnrollments)
        .innerJoin(classes, eq(classes.id, classEnrollments.classId))
        .innerJoin(students, eq(students.id, classEnrollments.studentId))
        .where(
          and(
            active(ctx.currentOrganizationId),
            eq(students.organizationId, ctx.currentOrganizationId),
            eq(students.id, input.studentId),
            eq(classEnrollments.status, "active")
          )
        )
        .orderBy(classes.startTime)
    ),
  getEnrolledStudents: classProcedure
    .input(z.object({ classId: id }))
    .query(async ({ ctx, input }) => {
      const org = ctx.currentOrganizationId;
      const [course] = await ctx.db
        .select({ id: classes.id })
        .from(classes)
        .where(and(active(org), eq(classes.id, input.classId)));
      if (!course) missing();
      return ctx.db
        .select({
          id: students.id,
          firstName: students.firstName,
          lastName: students.lastName,
          program: students.program,
          beltRank: students.beltRank,
        })
        .from(classEnrollments)
        .innerJoin(students, eq(students.id, classEnrollments.studentId))
        .where(
          and(
            eq(students.organizationId, org),
            eq(classEnrollments.classId, input.classId),
            eq(classEnrollments.status, "active")
          )
        )
        .orderBy(students.lastName, students.firstName);
    }),
  create: classProcedure
    .input(
      classFields.extend({ capacity: classFields.shape.capacity.default(20) })
    )
    .mutation(async ({ ctx, input }) => {
      const extra = await prepare(ctx.db, ctx.currentOrganizationId, input);
      const [result] = await ctx.db
        .insert(classes)
        .values({
          ...input,
          ...extra,
          organizationId: ctx.currentOrganizationId,
          enrolled: 0,
          isActive: 1,
        });
      return { success: true, id: result.insertId };
    }),
  update: classProcedure
    .input(
      classFields
        .partial()
        .extend({
          id,
          isActive: z.union([z.literal(0), z.literal(1)]).optional(),
        })
    )
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      const scope = and(
        eq(classes.id, id),
        eq(classes.organizationId, ctx.currentOrganizationId)
      );
      return ctx.db.transaction(async tx => {
        const [course] = await tx
          .select(fields)
          .from(classes)
          .where(scope)
          .for("update");
        if (!course) missing();
        if (data.capacity != null && data.capacity < course.enrolled)
          invalid("Capacity must cover the current roster.");
        const changes = await prepare(
          tx,
          ctx.currentOrganizationId,
          data,
          course
        );
        await tx.update(classes).set(changes).where(scope);
        if (data.capacity != null && data.capacity > course.capacity) await fillSeats(tx, ctx.currentOrganizationId, id);
        return { success: true };
      });
    }),
  delete: classProcedure
    .input(z.object({ id }))
    .mutation(async ({ ctx, input }) => {
      const [result] = await ctx.db
        .update(classes)
        .set({ isActive: 0 })
        .where(
          and(active(ctx.currentOrganizationId), eq(classes.id, input.id))
        );
      if (!result.affectedRows) missing();
      return { success: true };
    }),
  bulkDelete: classProcedure
    .input(z.object({ ids: z.array(id).min(1).max(500) }))
    .mutation(async ({ ctx, input }) => {
      const [result] = await ctx.db
        .update(classes)
        .set({ isActive: 0 })
        .where(
          and(active(ctx.currentOrganizationId), inArray(classes.id, input.ids))
        );
      return { success: true, deletedCount: result.affectedRows };
    }),
  getInstructors: classProcedure.query(({ ctx }) =>
    ctx.db
      .select({
        id: teamMembers.id,
        name: teamMembers.name,
        role: teamMembers.role,
        email: teamMembers.email,
        phone: teamMembers.phone,
        photoUrl: teamMembers.photoUrl,
      })
      .from(teamMembers)
      .where(
        and(
          eq(teamMembers.organizationId, ctx.currentOrganizationId),
          eq(teamMembers.isActive, 1),
          inArray(teamMembers.role, [
            "instructor",
            "coach",
            "trainer",
            "manager",
            "owner",
          ])
        )
      )
      .orderBy(teamMembers.name)
  ),
});
