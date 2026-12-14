// Node 22.13+. Exercise generated SQL with local data; not a MySQL lock test.
const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
import { drizzle } from "drizzle-orm/mysql-proxy";
import { test, vi, expect } from "vitest";
import { catalog, changeBooking } from "./booking";
vi.mock("./db", () => ({ getDb: vi.fn() }));
function fixture() {
  const sql = new DatabaseSync(":memory:");
  sql.function("date_format", (value, format) => value);
  sql.exec(`
 create table organizations(id integer primary key, timezone text);
 insert into organizations values (1,'UTC');
 create table classes(id integer primary key,name,time,startTime,dayOfWeek,recurring_pattern,room,capacity,start_date,end_date,organizationId,isActive,enrolled);
 insert into classes values (11,'Open mat','4pm',null,'Monday','weekly','Studio',1,null,null,1,1,0);
 create table class_booking_rules(classId integer primary key,organizationId,enabled,staffId);
 insert into class_booking_rules values(11,1,1,25);
 create table students(id integer primary key,organizationId,status);
 insert into students values (1,1,'Active'),(2,1,'Active'),(3,1,'Active'),(4,2,'Active'),(5,1,'Inactive');
 alter table students add dateOfBirth text; alter table students add beltRank text; alter table students add program text;
 create table student_tuition(id integer primary key,studentId,amount,dueDate,paidDate,status);
 create table class_booking_limits(classId integer primary key, organizationId,minAge,maxAge,program,belt,clearTuition);
 create table class_wait_queue(id integer primary key autoincrement,organizationId,classId,studentId,createdAt);
 create table class_enrollments(id integer primary key autoincrement,studentId,classId,smsRemindersEnabled,status,createdAt,updatedAt);
 create table student_messages(id integer primary key,studentId,senderType,senderId,senderName,subject,content,isRead,parentMessageId,priority,readAt,createdAt,updatedAt);
 `);
  const db = drizzle(async (s, p, m) => {
    const stmt = sql.prepare(
      s.replace(/ for (share|update)$/i, "").replace(/\bdefault\b/gi, "null")
    );
    stmt.setReturnArrays(true);
    if (m === "execute")
      return { rows: [{ affectedRows: stmt.run(...p).changes }] };
    return { rows: stmt.all(...p) };
  });
  db.transaction = async cb => {
    sql.exec("BEGIN");
    try {
      const result = await cb(db);
      sql.exec("COMMIT");
      return result;
    } catch (e) {
      sql.exec("ROLLBACK");
      throw e;
    }
  };
  return {
    sql,
    view: async id => (await catalog(db, 1, id))[0],
    act: (id, action, record) =>
      changeBooking(db, 1, id, { classId: 11, action, record }),
  };
}
test("enforces capacity, promotes in order and notifies only enrolled members", async () => {
  const { view, act, sql } = fixture();
  await act(1, "book");
  await expect(act(1, "book")).rejects.toThrow(/already/);
  await expect(act(2, "book")).rejects.toThrow(/filled/);
  await act(2, "wait");
  await act(3, "wait");
  const first = (await view(1)).booked;
  expect(first).toBe(1);
  await expect(act(2, "cancel", first)).rejects.toThrow(/changed/);
  await act(1, "cancel", first);
  expect(await view(2)).toMatchObject({
    booked: 2,
    waiting: null,
    available: 0,
  });
  expect((await view(3)).waiting).toBe(2);
  expect(
    sql
      .prepare("select studentId from student_messages order by id")
      .all()
      .map(r => r.studentId)
  ).toEqual([1, 2]);
  await act(3, "leave", 2);
  await act(2, "cancel", 2);
  await act(1, "book");
  await expect(act(1, "cancel", first)).rejects.toThrow(/changed/);
  expect(sql.prepare("select enrolled from classes").get().enrolled).toBe(1);
});
test("rejects outsiders, inactive members, disabled, expired and one-time classes", async () => {
  const { view, act, sql } = fixture();
  await expect(act(4, "book")).rejects.toThrow(/closed/);
  await expect(act(5, "book")).rejects.toThrow(/active membership/);
  for (const update of [
    "update classes set recurring_pattern='one_time'",
    "update classes set recurring_pattern='weekly',end_date='2000-01-01'",
    "update classes set end_date=null;update class_booking_rules set enabled=0",
  ]) {
    sql.exec(update);
    expect(await view(1)).toBeUndefined();
    await expect(act(1, "book")).rejects.toThrow(/closed/);
  }
});
test("rolls back enrollment if notification fails", async () => {
  const { view, act, sql } = fixture();
  sql.exec("drop table student_messages");
  await expect(act(1, "book")).rejects.toThrow();
  expect((await view(1)).available).toBe(1);
});
test("applies age, program, rank and overdue checks to enrollment and waitlisting", async () => {
  const { view, act, sql } = fixture();
  sql.exec(
    "insert into class_booking_limits values(11,1,6,12,'Karate','White',1)"
  );
  expect((await view(1)).restriction).toMatch(/birth date/);
  await expect(act(1, "book")).rejects.toThrow(/birth date/);
  const year = new Date().getUTCFullYear();
  sql.exec("update students set dateOfBirth='" + (year - 13) + "-01-01'");
  await expect(act(1, "book")).rejects.toThrow(/Maximum/);
  sql.exec("update students set dateOfBirth='" + (year - 6) + "-01-01'");
  await expect(act(1, "book")).rejects.toThrow(/Program/);
  sql.exec("update students set program=' karate '");
  await expect(act(1, "book")).rejects.toThrow(/Belt/);
  sql.exec(
    "update students set beltRank='white';insert into student_tuition values(34,2,500,'2000-01-01',null,'pending')"
  );
  await act(1, "book");
  expect((await view(2)).restriction).toMatch(/tuition/);
  await expect(act(2, "wait")).rejects.toThrow(/tuition/);
  sql.exec("update student_tuition set status='paid'");
  await act(2, "wait");
});
test("rechecks the queue and allows cancellation and departure after eligibility changes", async () => {
  const { view, act, sql } = fixture();
  await act(1, "book");
  await act(2, "wait");
  await act(3, "wait");
  sql.exec(
    "insert into class_booking_limits values(11,1,null,null,null,'Blue',0);update students set beltRank='Blue' where id=3"
  );
  await act(1, "cancel", 1);
  expect((await view(3)).booked).toBe(2);
  expect((await view(2)).waiting).toBe(1);
  await act(2, "leave", 1);
});

test("blocks the old shared wizard even for administrators, before querying", async () => {
  const { setupWizardRouter } = await import("./setupWizardRouter");
  const { setupModeRouter } = await import("./setupModeRouter");
  const { emailTemplatesRouter } = await import("./emailTemplatesRouter");
  const ctx = {
    user: { id: 1 },
    currentOrganizationId: 1,
    organizationRole: "owner",
    db: {},
  };
  await expect(
    setupWizardRouter.createCaller(ctx).getBrand()
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: expect.stringContaining("/setup-wizard"),
  });
  await expect(
    setupWizardRouter.createCaller(ctx).completeSetup()
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(
    setupModeRouter.createCaller(ctx).getStatus({ organizationId: 2 })
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(
    emailTemplatesRouter
      .createCaller({ ...ctx, organizationRole: "read_only" })
      .revertToDefault({ templateType: "welcome" })
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});
