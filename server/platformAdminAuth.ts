import { z } from "zod";
import { router, publicProcedure } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import { users } from "../drizzle/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { issueSession, loginBlocked } from "./auth/localSession";
import { getSessionCookieOptions } from "./_core/cookies";
import { COOKIE_NAME } from "@shared/const";

export const platformAdminAuthRouter = router({
  login: publicProcedure
    .input(z.object({ email: z.string().trim().toLowerCase().max(320).email(), password: z.string().min(1).max(4096) }))
    .mutation(async ({ input, ctx }) => {
      if (loginBlocked(ctx.req, input.email))
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many attempts. Wait 15 minutes." });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Sign-in unavailable." });
      const [user] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
      if (
        !user?.password ||
        !(await bcrypt.compare(input.password, user.password)) ||
        user.globalRole !== "platform_admin"
      ) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Unable to sign in with this administrator account." });
      }
      await issueSession(db, user, ctx.req, ctx.res);
      return { success: true };
    }),
  logout: publicProcedure.mutation(({ ctx }) => {
    const options = getSessionCookieOptions(ctx.req);
    ctx.res.clearCookie(COOKIE_NAME, options);
    ctx.res.clearCookie("session", options);
    ctx.req.session?.destroy?.(() => {});
    return { success: true };
  }),
});
