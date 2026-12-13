import { and, eq, desc, count, max } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { signedWaivers, students, organizations } from "../drizzle/schema";
import { router } from "./_core/trpc";
import { schoolReader, schoolManager } from "./schoolManagement";

// Only a saved, administrator-reviewed public form can be offered to staff.
// No personalized query tokens, custom schemes, relative paths or inline credentials.
export function approvedDestination(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length > 500 ||
    !/^https:\/\//i.test(value) ||
    /[?#@\\\s]/.test(value)
  )
    return null;
  try {
    const u = new URL(value);
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.port ||
      !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname) ||
      /\.(local|internal|localhost)$/i.test(u.hostname)
    )
      return null;
    return u.href.length <= 500 ? u.href : null;
  } catch {
    return null;
  }
}
function settings(raw: string | null): Record<string, unknown> | null {
  if (!raw) return {};
  try {
    const obj = JSON.parse(raw);
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : null;
  } catch {
    return null;
  }
}

// No unsigned parent links or inferred student IDs. A front desk request is
// not a signed waiver; existing records are visible only within the school.
export const waiverRouter = router({
  register: schoolReader.query(async ({ ctx }) => {
    const { db, org } = ctx.access;
    // One projection per student. Do not transfer names of signers, signature data,
    // contact details, document links or IP addresses to the register.
    return db
      .select({
        id: students.id,
        first: students.firstName,
        last: students.lastName,
        status: students.status,
        program: students.program,
        records: count(signedWaivers.id),
        latest: max(signedWaivers.signedAt),
      })
      .from(students)
      .leftJoin(signedWaivers, eq(signedWaivers.studentId, students.id))
      .where(eq(students.organizationId, org))
      .groupBy(
        students.id,
        students.firstName,
        students.lastName,
        students.status,
        students.program
      )
      .orderBy(students.lastName, students.firstName, students.id);
  }),
  form: schoolReader.query(async ({ ctx }) => {
    const { org, db, canManage } = ctx.access;
    const [row] = await db
      .select({ raw: organizations.settings })
      .from(organizations)
      .where(eq(organizations.id, org))
      .limit(1);
    if (!row) throw new TRPCError({ code: "NOT_FOUND" });
    const saved = settings(row.raw)?.reviewedWaiverForm as
      | { url?: unknown; reviewedBy?: unknown; reviewedAt?: unknown }
      | undefined;
    const url =
      saved &&
      typeof saved.reviewedBy === "number" &&
      typeof saved.reviewedAt === "string"
        ? approvedDestination(saved.url)
        : null;
    return { canManage, url };
  }),
  saveForm: schoolManager
    .input(
      z.object({
        url: z.string().trim().max(500).nullable(),
        reviewed: z.literal(true),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { org, db } = ctx.access;
      const url = approvedDestination(input.url);
      if (input.url !== null && !url)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Enter a public HTTPS form URL without query parameters.",
        });
      await db.transaction(async tx => {
        const [row] = await tx
          .select({ raw: organizations.settings })
          .from(organizations)
          .where(eq(organizations.id, org))
          .for("update");
        const config = row && settings(row.raw);
        if (!config)
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "School settings need review.",
          });
        if (url)
          config.reviewedWaiverForm = {
            url,
            reviewedBy: ctx.user.id,
            reviewedAt: new Date().toISOString(),
          };
        else delete config.reviewedWaiverForm;
        await tx
          .update(organizations)
          .set({ settings: JSON.stringify(config) })
          .where(eq(organizations.id, org));
      });
      return { success: true };
    }),
  getWaiverStatus: schoolReader
    .input(z.object({ studentId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      if (!ctx.db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [record] = await ctx.db
        .select({
          id: signedWaivers.id,
          signedAt: signedWaivers.signedAt,
          signerType: signedWaivers.signerType,
        })
        .from(signedWaivers)
        .innerJoin(students, eq(signedWaivers.studentId, students.id))
        .where(
          and(
            eq(students.organizationId, ctx.currentOrganizationId),
            eq(students.id, input.studentId)
          )
        )
        .orderBy(desc(signedWaivers.signedAt))
        .limit(1);
      return { hasWaiver: !!record, waiver: record ?? null };
    }),
});
