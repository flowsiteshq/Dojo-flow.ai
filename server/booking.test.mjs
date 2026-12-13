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
