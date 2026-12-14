import { varchar, int, mysqlTable, timestamp } from "drizzle-orm/mysql-core";
import { sql } from "drizzle-orm";
import { getDb } from "./db";

export const waitQueue = mysqlTable("class_wait_queue", {
  id: int().autoincrement().primaryKey(),
  organizationId: int().notNull(),
  classId: int().notNull(),
  studentId: int().notNull(),
  createdAt: timestamp({ mode: "string" }).defaultNow().notNull(),
});
export async function ensureQueue() {
  const db = await getDb();
  if (!db) return;
  await db.execute(sql`CREATE TABLE IF NOT EXISTS class_wait_queue (
    id INT AUTO_INCREMENT PRIMARY KEY, organizationId INT NOT NULL, classId INT NOT NULL,
    studentId INT NOT NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY waiting_once (organizationId, classId, studentId),
    INDEX class_queue (organizationId, classId, id))`);
  await db.execute(
    sql`CREATE TABLE IF NOT EXISTS class_booking_rules (classId INT PRIMARY KEY, organizationId INT NOT NULL, enabled INT NOT NULL DEFAULT 0, staffId INT NOT NULL, INDEX school_booking (organizationId,enabled))`
  );
  await db.execute(sql`CREATE TABLE IF NOT EXISTS class_booking_limits (
    classId INT PRIMARY KEY, organizationId INT NOT NULL,
    minAge INT, maxAge INT, program VARCHAR(100), belt VARCHAR(100), clearTuition INT NOT NULL DEFAULT 0)`);
}

export const bookingLimits = mysqlTable("class_booking_limits", {
  classId: int().primaryKey(),
  organizationId: int().notNull(),
  minAge: int(),
  maxAge: int(),
  program: varchar({ length: 100 }),
  belt: varchar({ length: 100 }),
  clearTuition: int().notNull().default(0),
});

export const bookingRules = mysqlTable("class_booking_rules", {
  classId: int().primaryKey(),
  organizationId: int().notNull(),
  enabled: int().notNull().default(0),
  staffId: int().notNull(),
});
