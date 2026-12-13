import { TRPCError } from "@trpc/server";
import { orgScopedProcedure, protectedProcedure } from "./_core/trpc";

export const billingOwnerProcedure = orgScopedProcedure.use(({ ctx, next }) => {
  if (ctx.organizationRole !== "owner" && ctx.organizationRole !== "admin")
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Only school owners and admins can access billing.",
    });
  return next();
});

// Legacy shared catalogs have no organization key. School prices belong to programs.
export const platformCatalogProcedure = protectedProcedure.use(
  ({ ctx, next }) => {
    if (ctx.user.globalRole !== "platform_admin")
      throw new TRPCError({ code: "FORBIDDEN" });
    return next();
  }
);
