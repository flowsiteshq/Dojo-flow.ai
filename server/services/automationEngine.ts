import { and, eq, sql } from "drizzle-orm";
import { getDb } from "../db";
import { leads } from "../../drizzle/schema";
import { flows, reminders } from "../growthSchema";
import { sequenceSteps, taskRows } from "../growthRules";

// The legacy sequence table lacks organization ownership. Do not use it to
// contact real people. Staff-reviewed tasks become due by time, no timer needed.
export async function triggerAutomation(triggerType: string, enrolledType: "lead" | "student", enrolledId: number) {
  if (triggerType !== "new_lead" || enrolledType !== "lead" || !Number.isSafeInteger(enrolledId) || enrolledId <= 0)
    return;
  const db = await getDb();
  if (!db) throw new Error("Task store unavailable");
  const [lead] = await db.select({ org: leads.organizationId }).from(leads).where(eq(leads.id, enrolledId)).limit(1);
  if (!lead?.org) return;
  const org = lead.org;
  const rules = await db
    .select({ id: flows.id, steps: flows.steps })
    .from(flows)
    .where(and(eq(flows.organizationId, org), eq(flows.active, 1)));
  const now = Date.now();
  for (const rule of rules) {
    const parsed = sequenceSteps.safeParse(JSON.parse(rule.steps));
    if (!parsed.success) continue;
    await db
      .insert(reminders)
      .values(taskRows(org, enrolledId, rule.id, parsed.data, now))
      .onDuplicateKeyUpdate({ set: { id: sql`id` } });
  }
}
// Kept for previous scheduler imports: the task due date is evaluated on read.
export async function processAutomations() {
  return { mode: "staff_review" as const };
}
