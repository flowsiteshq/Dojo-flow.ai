import { getDb } from "./db";
import { leads, studentAttendance, students } from "../drizzle/schema";
import { eq, and, lt, gte, lte, count, ne, isNull, or, notInArray } from "drizzle-orm";

export interface Alert {
  id: string;
  type: "lead_followup_overdue" | "at_risk_students";
  severity: "info" | "warn" | "critical";
  title: string;
  description: string;
  count: number;
  link: string;
}

export async function getDashboardAlerts(organizationId: number): Promise<Alert[]> {
  const db = await getDb();
  if (!db) return [];

  const alerts: Alert[] = [];
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

  // Alert 1: Lead follow-up overdue (no contact in 7+ days)
  const overdueLeads = await db
    .select({ count: count() })
    .from(leads)
    .where(
      and(
        eq(leads.organizationId, organizationId),
        or(isNull(leads.source),ne(leads.source,"Fictitious - Lead Orbit Test")),
        notInArray(leads.status,["Enrolled","Lost/Winback"]),
        lt(leads.lastContactDate, sevenDaysAgo.toISOString())
      )
    );

  if ((overdueLeads[0]?.count || 0) > 0) {
    alerts.push({
      id: "lead_followup_overdue",
      type: "lead_followup_overdue",
      severity: "warn",
      title: "Lead Follow-up Overdue",
      description: `${overdueLeads[0]?.count || 0} leads haven't been contacted in 7+ days`,
      count: overdueLeads[0]?.count || 0,
      link: "/leads?filter=due",
    });
  }

  // Alert 2: At-risk students (no attendance in 14+ days OR missed 2+ classes in 7 days)
  const now_str = now.toISOString();
  const sevenDaysAgo_str = sevenDaysAgo.toISOString();
  const fourteenDaysAgo_str = fourteenDaysAgo.toISOString();

  // Students with no attendance in 14 days
  const inactiveStudents = await db
    .select({ studentId: studentAttendance.studentId })
    .from(studentAttendance).innerJoin(students,eq(students.id,studentAttendance.studentId))
    .where(
      and(
        eq(students.organizationId,organizationId),eq(studentAttendance.status,"attended"),
        gte(studentAttendance.classDate, fourteenDaysAgo_str),
        lte(studentAttendance.classDate, now_str)
      )
    );

  const inactiveStudentIds = new Set(inactiveStudents.map((a) => a.studentId));

  const allActiveStudents = await db
    .select({ id: students.id })
    .from(students)
    .where(
      and(
        eq(students.organizationId, organizationId),
        eq(students.status, "Active"),lte(students.createdAt,fourteenDaysAgo_str)
      )
    );

  const atRiskCount = allActiveStudents.filter((s) => !inactiveStudentIds.has(s.id)).length;

  if (atRiskCount > 0) {
    alerts.push({
      id: "at_risk_students",
      type: "at_risk_students",
      severity: "critical",
      title: "At-Risk Students",
      description: `${atRiskCount} active students have no attendance in 14+ days`,
      count: atRiskCount,
      link: "/students?filter=at-risk",
    });
  }

  return alerts;
}
