import { drizzle } from "drizzle-orm/mysql2";
import { describe, it, expect, vi } from "vitest";
import { classesRouter } from "./classesRouter";
import { leadsRouter, leadSourcesRouter } from "./leadsRouter";
import type { TrpcContext } from "./_core/context";
import { classConflicts } from "../client/src/components/classScheduleModel";
import {
  filterLeads,
  followUp,
  localDay,
  type Lead,
} from "../client/src/components/leadPipelineModel";

vi.mock("./db", () => ({
  getDb: vi.fn(() => {
    throw new Error("Unexpected access to a live database");
  }),
}));
function context(overrides: Partial<TrpcContext> = {}): TrpcContext {
  return {
    user: { id: 1, name: "Staff" },
    currentOrganizationId: 42,
    organizationRole: "staff",
    db: {},
    ...overrides,
  } as TrpcContext;
}
describe("Scoped class & lead workspaces", () => {
  it("requires authenticated membership and respects read-only access", async () => {
    await expect(
      classesRouter.createCaller(context({ user: null })).getAll()
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      leadsRouter
        .createCaller(context({ currentOrganizationId: null }))
        .getByStatus()
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    const readOnly = context({ organizationRole: "read_only" });
    await expect(
      leadSourcesRouter.createCaller(readOnly).toggle({ id: 1, isActive: 1 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      classesRouter.createCaller(readOnly).bulkDelete({ ids: [1] })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("keeps enrollment counts correlated to the active school and class in generated SQL", async () => {
    const query = vi.fn(
      async (_statement: { sql: string }, _params: unknown[]) => [[], []]
    );
    const db = drizzle({ query } as any);
    await classesRouter.createCaller(context({ db: db as any })).getAll();
    const [{ sql }, params] = query.mock.calls[0];
    expect(sql).toContain("`class_enrollments`.`classId` = `classes`.`id`");
    expect(sql).toContain(
      "`students`.`organizationId` = `classes`.`organizationId`"
    );
    expect(params).toEqual([42, 1]);
  });
  it("guards timelines and scoring before loading private records", async () => {
    const where = vi.fn(async () => []);
    const db = { select: () => ({ from: () => ({ where }) }) };
    const caller = leadsRouter.createCaller(context({ db: db as any }));
    await expect(
      caller.getActivities({ leadId: 3, limit: 10 })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      caller.addActivity({ leadId: 3, type: "note", content: "Test" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.getScore({ leadId: 3 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(where).toHaveBeenCalledTimes(3);
  });
  it("rejects invalid lead stages and dates", async () => {
    const caller = leadsRouter.createCaller(context());
    await expect(
      caller.updateStatus({ id: 1, status: "arbitrary" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller.create({
        firstName: "Test",
        lastName: "Student",
        nextFollowUpDate: "2026-02-30",
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("validates timing and writes a derived duration, school, and real insert id", async () => {
    const values = vi.fn(async () => [{ insertId: 17 }]);
    const db = { insert: () => ({ values }) };
    const caller = classesRouter.createCaller(context({ db: db as any }));
    const course = {
      name: "Karate",
      dayOfWeek: "Mon, Wed",
      time: "9 AM",
      startTime: "09:00",
      endTime: "09:45",
    };
    await expect(
      caller.create({ ...course, endTime: "08:45" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller.create({ ...course, capacity: 0 })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(values).not.toHaveBeenCalled();
    await expect(caller.create(course)).resolves.toMatchObject({ id: 17 });
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 42,
        enrolled: 0,
        time: "9:00 AM - 9:45 AM",
        duration: 45,
      })
    );
  });
  it("does not lower capacity below active enrollments", async () => {
    const update = vi.fn();
    const tx = {
      update,
      select: () => ({
        from: () => ({
          where: () => ({ for: async () => [{ enrolled: 12 }] }),
        }),
      }),
    };
    const db = { transaction: (fn: (arg: typeof tx) => unknown) => fn(tx) };
    const caller = classesRouter.createCaller(context({ db: db as any }));
    await expect(caller.update({ id: 2, capacity: 10 })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(update).not.toHaveBeenCalled();
  });
});
describe("Class schedule and lead queue", () => {
  it("recognizes overlapping rooms and staff but not adjacent sessions or the same class", () => {
    const event = {
      id: 1,
      name: "Youth",
      dayOfWeek: "Mon, Wed",
      startTime: "09:00",
      endTime: "10:00",
      room: "Studio",
      instructorId: 2,
    };
    const events = [
      event,
      { ...event, id: 2, dayOfWeek: "Wednesday", startTime: "09:30" },
      { ...event, id: 3, startTime: "10:00", endTime: "11:00" },
      { ...event, id: 4, dayOfWeek: "Tue" },
    ];
    expect(classConflicts(events, event)).toMatchObject([
      { id: 2, reason: "Instructor and room" },
    ]);
  });
  it("uses local calendar days, excludes closed leads, and matches phone digits", () => {
    const lead = {
      id: 1,
      first_name: "Jordan",
      last_name: "Ray",
      phone: "+1 (555) 841-0000",
      status: "new_lead",
      next_follow_up: "2026-12-12",
    } as Lead;
    const day = localDay(new Date(2026, 11, 13, 23, 59));
    expect(day).toBe("2026-12-13");
    expect(followUp(lead, day)).toEqual("Overdue");
    const leads: Lead[] = [
      lead,
      { ...lead, id: 2, status: "enrolled" },
      { ...lead, id: 3, status: "lost_winback" },
      { ...lead, id: 4, next_follow_up: "2026-12-14" },
    ];
    expect(filterLeads(leads, "555841", "due", day)).toEqual([lead]);
    expect(filterLeads(leads, "jordan ray", "upcoming", day)).toHaveLength(1);
  });
});

describe("Internal trial appointments", () => {
  const future = "2099-04-03T16:30:00.000Z";
  function fixture(existing: boolean) {
    const rows = existing
      ? [
          {
            id: 19,
            metadata: JSON.stringify({ dfTrial: future, priorStage: "new" }),
            previousStatus: "New Lead",
          },
        ]
      : [];
    const insert = vi.fn(),
      update = vi.fn();
    const read = vi
      .fn()
      .mockResolvedValueOnce([
        { status: "Intro Scheduled", stage: "trial_scheduled" },
      ])
      .mockResolvedValueOnce(rows);
    const tx = {
      select: () => ({ from: () => ({ where: () => ({ for: read }) }) }),
      insert: () => ({ values: insert }),
      update: () => ({
        set: (value: unknown) => ({ where: () => update(value) }),
      }),
    };
    const db = { transaction: (fn: (tx: unknown) => unknown) => fn(tx) };
    return {
      caller: leadsRouter.createCaller(context({ db: db as any })),
      insert,
      update,
      read,
    };
  }
  it("requires staff access and rejects past or duplicate appointments", async () => {
    const input = { action: "schedule" as const, leadId: 7, startsAt: future };
    await expect(
      leadsRouter
        .createCaller(context({ organizationRole: null }))
        .changeTrial(input)
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    const duplicate = fixture(true);
    await expect(duplicate.caller.changeTrial(input)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(duplicate.insert).not.toHaveBeenCalled();
    await expect(
      fixture(false).caller.changeTrial({
        ...input,
        startsAt: "2020-01-01T00:00:00Z",
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("logs a staff meeting under lock and only cancels the selected appointment", async () => {
    const schedule = fixture(false);
    await schedule.caller.changeTrial({
      action: "schedule",
      leadId: 7,
      startsAt: future,
    });
    expect(schedule.read).toHaveBeenCalledWith("update");
    expect(schedule.insert).toHaveBeenCalledWith(
      expect.objectContaining({ type: "meeting", leadId: 7, createdById: 1 })
    );
    const stale = fixture(true);
    await expect(
      stale.caller.changeTrial({
        action: "cancel",
        leadId: 7,
        appointmentId: 20,
      })
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(stale.update).not.toHaveBeenCalled();
    const cancel = fixture(true);
    await cancel.caller.changeTrial({
      action: "cancel",
      leadId: 7,
      appointmentId: 19,
    });
    expect(cancel.update).toHaveBeenCalledWith({
      title: "Cancelled trial appointment",
      metadata: null,
    });
    expect(cancel.update).toHaveBeenCalledWith({
      status: "New Lead",
      stage: "new",
    });
  });
});
