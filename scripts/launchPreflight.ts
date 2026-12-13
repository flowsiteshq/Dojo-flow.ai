// Non-mutating, aggregate-only staging check. It never reads DATABASE_URL or prints secrets.
import mysql, { type RowDataPacket } from "mysql2/promise";

const checks: Record<string, string> = {
  users: "id openId email emailVerified",
  organization_users: "userId organizationId role",
  organizations: "id name",
  school_profiles: "organization_id school_name",
  students: "id organizationId status beltRank",
  leads: "id organizationId nextFollowUpDate status",
  student_accounts: "studentId email isActive",
  classes: "id organizationId capacity dayOfWeek",
  class_sessions: "classId sessionDate",
  class_enrollments: "classId studentId status",
  class_wait_queue: "organizationId studentId classId",
  student_attendance: "studentId classId classDate status isQualified",
  belt_progress: "studentId currentBelt nextBelt",
  student_tuition: "studentId amount dueDate paidDate status",
  team_members: "id organizationId isActive",
  merchandise_items: "id organization_id",
  growth_campaigns: "organizationId createdBy state",
  growth_sequences: "organizationId createdBy active",
  growth_reminders: "organizationId leadId sequenceId",
  ai_credit_balance: "organizationId balance",
  ai_credit_transactions: "organizationId amount balanceAfter",
};

let failures = 0;
function check(ok: boolean, label: string) {
  if (!ok) failures++;
  console.log(ok ? "OK" : "CHECK", label);
}

async function main() {
  const env = process.env;
  if (
    env.RAILWAY_ENVIRONMENT_NAME?.toLowerCase() === "production" ||
    env.NODE_ENV === "production"
  ) {
    throw new Error("Staging only");
  }
  check((env.JWT_SECRET?.length || 0) >= 24, "Session signing secret length");
  check(
    Boolean(env.SENDGRID_API_KEY && env.SENDGRID_FROM_EMAIL),
    "Email delivery credentials and verified sender setting"
  );
  check(
    Boolean(
      env.OPENAI_API_KEY ||
        (env.BUILT_IN_FORGE_API_KEY && env.BUILT_IN_FORGE_API_URL)
    ),
    "AI provider settings for full Kai"
  );
  check(
    Boolean(
      env.STRIPE_SECRET_KEY?.startsWith("sk_test_") &&
        env.STRIPE_WEBHOOK_SECRET &&
        !env.STRIPE_LIVE_SECRET_KEY &&
        !env.STRIPE_LIVE_WEBHOOK_SECRET
    ),
    "Stripe test mode without live keys"
  );
  check(
    Buffer.byteLength(env.PAYMENT_ENCRYPTION_KEY || "") >= 32,
    "Payment credential storage key"
  );
  const url = env.STAGING_DATABASE_URL;
  if (!url) {
    check(false, "No STAGING_DATABASE_URL supplied; database checks skipped");
    return;
  }
  const db = await mysql.createConnection(url);
  try {
    const [columns] = await db.query<RowDataPacket[]>(
      "SELECT TABLE_NAME AS tbl, COLUMN_NAME AS col FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()"
    );
    const present = new Set(columns.map(r => r.tbl + "." + r.col));
    const missing = Object.entries(checks).flatMap(([table, cols]) =>
      cols
        .split(" ")
        .map(c => table + "." + c)
        .filter(c => !present.has(c))
    );
    check(
      !missing.length,
      missing.length
        ? "Missing: " + missing.join(", ")
        : "Selected schema columns"
    );
    if (missing.length) return;
    const tests = [
      [
        "No duplicate school balances",
        "SELECT COUNT(*) AS n FROM (SELECT organizationId FROM ai_credit_balance GROUP BY organizationId HAVING COUNT(*) > 1) AS d",
      ],
      [
        "No unassigned inventory",
        "SELECT COUNT(*) AS n FROM merchandise_items WHERE organization_id IS NULL",
      ],
      [
        "No cross-school or orphaned enrollment",
        "SELECT COUNT(*) AS n FROM class_enrollments e LEFT JOIN students s ON s.id=e.studentId LEFT JOIN classes c ON c.id=e.classId WHERE s.organizationId IS NULL OR c.organizationId IS NULL OR c.organizationId<>s.organizationId",
      ],
      [
        "No cross-school or orphaned queue entries",
        "SELECT COUNT(*) AS n FROM class_wait_queue q LEFT JOIN students s ON s.id=q.studentId LEFT JOIN classes c ON c.id=q.classId WHERE s.organizationId IS NULL OR c.organizationId IS NULL OR c.organizationId<>q.organizationId OR s.organizationId<>q.organizationId",
      ],
      [
        "No duplicate memberships",
        "SELECT COUNT(*) AS n FROM (SELECT userId, organizationId FROM organization_users GROUP BY userId, organizationId HAVING COUNT(*)>1) AS d",
      ],
      [
        "No duplicate active portal emails",
        "SELECT COUNT(*) AS n FROM (SELECT LOWER(TRIM(email)) FROM student_accounts WHERE isActive=1 GROUP BY LOWER(TRIM(email)) HAVING COUNT(*)>1) AS d",
      ],
    ];
    for (const [name, sql] of tests) {
      const [rows] = await db.query<RowDataPacket[]>(sql);
      check(Number(rows[0].n) === 0, name);
    }
  } finally {
    await db.end();
  }
}
main()
  .catch(() =>
    check(false, "Check stopped. Verify staging, read access and schema.")
  )
  .finally(() => {
    console.log(
      "Configuration and selected schema checks only. Provider delivery and end-to-end tests are still required."
    );
    if (failures) process.exitCode = 1;
  });
