import { z } from "zod";
import { publicProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import bcrypt from "bcryptjs";
import { getDb } from "./db";
import { users } from "../drizzle/schema";
import { eq, and } from "drizzle-orm";
import { issueSession, loginBlocked } from "./auth/localSession";

// Older clients used placeholder email/SMS providers. Do not generate, accept,
// persist, or log those codes. New account creation runs through /api/auth/register.
const retired = publicProcedure.input(z.unknown()).mutation(() => {
  throw new TRPCError({
    code: "PRECONDITION_FAILED",
    message:
      "Open /owner to sign in or create an account. For email-code accounts, use Forgot password.",
  });
});

export const ownerAuthRouter = router({
  signup: retired,
  verifyCode: retired,
  requestLoginCode: retired,

  // Preserve existing password clients, using the same limits, school selection
  // and signed cookies as /api/auth/login.
  login: publicProcedure
    .input(
      z.object({
        email: z.string().trim().max(320).email().toLowerCase(),
        password: z.string().min(1).max(4096).optional(),
        code: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      if (!input.password || input.code) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Use a password or open /forgot-password to set one.",
        });
      }
      if (loginBlocked(ctx.req, input.email)) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Try again in 15 minutes.",
        });
      }
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database not available",
        });
      const [user] = await db
        .select()
        .from(users)
        .where(and(eq(users.email, input.email), eq(users.role, "owner")))
        .limit(1);
      if (
        !user?.password ||
        !(await bcrypt.compare(input.password, user.password))
      ) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Invalid email or password",
        });
      }

      const { active } = await issueSession(db, user, ctx.req, ctx.res);
      return {
        success: true,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
        hasOrganization: !!active,
        organizationId: active?.organizationId ?? null,
        organizationName: active?.organizationName ?? null,
      };
    }),
});
