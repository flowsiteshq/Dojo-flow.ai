import { TRPCError } from "@trpc/server";
import type { TrpcContext } from "./_core/context";
import { orgScopedProcedure } from "./_core/trpc";

// createContext derives both values from the authenticated user's verified memberships.
export function schoolAccess(ctx: TrpcContext) {
  const { db, organizationRole: role, currentOrganizationId: org } = ctx;
  if (!ctx.user)
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Sign in to continue.",
    });
  if (!db)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Database unavailable.",
    });
  if (!org || !role)
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Select a school to continue.",
    });
  return { db, org, role, canManage: role === "owner" || role === "admin" };
}

export const schoolReader = orgScopedProcedure.use(({ ctx, next }) =>
  next({ ctx: { ...ctx, access: schoolAccess(ctx) } })
);
export const schoolManager = schoolReader.use(({ ctx, next }) => {
  if (!ctx.access.canManage)
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "A school administrator is required.",
    });
  return next({ ctx });
});
