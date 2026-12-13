import { int, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";
import { sql } from "drizzle-orm";
import { getDb } from "./db";

// Dedicated tables: legacy campaigns were dropped, and older automations have
// no tenant key. Never infer ownership of historical records from user IDs.
export const broadcasts = mysqlTable("growth_campaigns", {
  id: int().autoincrement().primaryKey(),
  organizationId: int().notNull(),
  createdBy: int().notNull(),
  name: varchar({ length: 180 }).notNull(),
  channel: varchar({ length: 12 }).notNull(),
  audience: varchar({ length: 16 }).notNull(),
  subject: varchar({ length: 200 }).notNull(),
  message: text().notNull(),
  program: varchar({ length: 100 }),
  state: varchar({ length: 16 }).notNull().default("draft"),
  recipients: int().notNull().default(0),
  revision: int().notNull().default(1),
  createdAt: timestamp({ mode: "string" }).defaultNow().notNull(),
  updatedAt: timestamp({ mode: "string" }).defaultNow().onUpdateNow().notNull(),
});
export const flows = mysqlTable("growth_sequences", {
  id: int().autoincrement().primaryKey(),
  organizationId: int().notNull(),
  createdBy: int().notNull(),
  name: varchar({ length: 180 }).notNull(),
  steps: text().notNull(),
  active: int().default(0).notNull(),
  revision: int().notNull().default(1),
  createdAt: timestamp({ mode: "string" }).defaultNow().notNull(),
  updatedAt: timestamp({ mode: "string" }).defaultNow().onUpdateNow().notNull(),
});
export const reminders = mysqlTable("growth_reminders", {
  id: int().autoincrement().primaryKey(),
  organizationId: int().notNull(),
  sequenceId: int().notNull(),
  leadId: int().notNull(),
  step: int().notNull(),
  label: varchar({ length: 180 }).notNull(),
  due: int().notNull(),
  doneBy: int(),
  createdAt: timestamp({ mode: "string" }).defaultNow().notNull(),
});

export async function ensureGrowthSchema() {
  const db = await getDb();
  if (!db) return;
  await db.execute(sql`CREATE TABLE IF NOT EXISTS growth_campaigns (
    id INT AUTO_INCREMENT PRIMARY KEY, organizationId INT NOT NULL, createdBy INT NOT NULL,
    name VARCHAR(180) NOT NULL, channel VARCHAR(12) NOT NULL, audience VARCHAR(16) NOT NULL,
    subject VARCHAR(200) NOT NULL, message TEXT NOT NULL, program VARCHAR(100),
    state VARCHAR(16) NOT NULL DEFAULT 'draft', recipients INT NOT NULL DEFAULT 0, revision INT NOT NULL DEFAULT 1,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX growth_campaigns_org (organizationId,updatedAt))`);
  await db.execute(sql`CREATE TABLE IF NOT EXISTS growth_sequences (
    id INT AUTO_INCREMENT PRIMARY KEY, organizationId INT NOT NULL, createdBy INT NOT NULL,
    name VARCHAR(180) NOT NULL, steps TEXT NOT NULL, active INT NOT NULL DEFAULT 0, revision INT NOT NULL DEFAULT 1,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX growth_sequences_org (organizationId,active))`);
  await db.execute(sql`CREATE TABLE IF NOT EXISTS growth_reminders (
    id INT AUTO_INCREMENT PRIMARY KEY, organizationId INT NOT NULL, sequenceId INT NOT NULL, leadId INT NOT NULL,
    step INT NOT NULL, label VARCHAR(180) NOT NULL, due INT NOT NULL, doneBy INT,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY growth_reminder_key (organizationId, sequenceId, leadId, step),
    INDEX growth_reminders_org (organizationId,doneBy,due))`);
}
