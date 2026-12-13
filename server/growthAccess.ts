import { and, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { organizationUsers } from "../drizzle/schema";
import { orgScopedProcedure } from "./_core/trpc";
import { getDb } from "./db";

export const growthRead = orgScopedProcedure.use(async ({ ctx, next }) => {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "School data is not available." });
  const [member] = await db
    .select({ role: organizationUsers.role })
    .from(organizationUsers)
    .where(
      and(eq(organizationUsers.userId, ctx.user.id), eq(organizationUsers.organizationId, ctx.currentOrganizationId))
    )
    .limit(1);
  if (!member) throw new TRPCError({ code: "FORBIDDEN", message: "Choose a school you belong to." });
  return next({ ctx: { ...ctx, growthDb: db, org: ctx.currentOrganizationId, growthRole: member.role } });
});
export const growthWrite = growthRead.use(({ ctx, next }) => {
  if (ctx.growthRole === "read_only")
    throw new TRPCError({ code: "FORBIDDEN", message: "This account has read-only access." });
  return next({ ctx });
});
export const growthAdmin = growthWrite.use(({ ctx, next }) => {
  if (ctx.growthRole !== "admin" && ctx.growthRole !== "owner")
    throw new TRPCError({ code: "FORBIDDEN", message: "An owner or administrator must approve this action." });
  return next({ ctx });
});
