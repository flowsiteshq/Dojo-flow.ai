import { router, publicProcedure } from "./_core/trpc";
import { z } from "zod";
import * as bcrypt from "bcryptjs";
import { getDb } from "./db";
import { users, organizationUsers, organizations } from "../drizzle/schema";
import { eq, and, or } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { getSessionCookieOptions } from "./_core/cookies";
import { locations } from "../drizzle/schema";
import { randomUUID } from "node:crypto";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { sdk } from "./_core/sdk";

/**
 * Staff Authentication Router
 * Handles staff/instructor login with organization resolution
 */
export const staffAuthRouter = router({
  /**
   * Staff login with email + password
   * Returns list of organizations the staff member belongs to
   */
  login: publicProcedure
    .input(
      z.object({
        email: z.string().email(),
        password: z.string().min(1).max(1024),
        locationSlug: z.string().trim().min(1).max(255).optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database connection failed",
        });
      }

      // Find user by email
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, input.email))
        .limit(1);

      if (!user) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Invalid email or password",
        });
      }

      // Verify password
      if (!user.password) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Invalid email or password",
        });
      }

      const isValidPassword = await bcrypt.compare(
        input.password,
        user.password
      );
      if (!isValidPassword) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Invalid email or password",
        });
      }

      // Check if user is staff
      if (user.role !== "staff") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "This login is for staff members only. Please use the correct login page for your role.",
        });
      }

      // Get all organizations this staff member belongs to
      let orgMemberships = await db
        .select({
          organizationId: organizationUsers.organizationId,
          role: organizationUsers.role,
          organizationName: organizations.name,
        })
        .from(organizationUsers)
        .innerJoin(
          organizations,
          eq(organizationUsers.organizationId, organizations.id)
        )
        .where(eq(organizationUsers.userId, user.id));

      if (input.locationSlug) {
        const matches = await db
          .select({ org: locations.organizationId })
          .from(locations)
          .where(
            and(
              eq(locations.isActive, 1),
              eq(locations.kioskEnabled, 1),
              or(
                eq(locations.kioskSlug, input.locationSlug),
                eq(locations.slug, input.locationSlug)
              )
            )
          )
          .limit(2);
        orgMemberships =
          matches.length === 1
            ? orgMemberships.filter(
                row => row.organizationId === matches[0].org
              )
            : [];
      }
      if (orgMemberships.length === 0) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "You are not associated with any school. Please contact your administrator.",
        });
      }

      // Create session token and set cookies (critical for auth to work)
      // Ensure user has an openId - if not, generate one and update the user record
      let openId = user.openId;
      if (!openId) {
        openId = "local_" + randomUUID();
        // Update the user record with the new openId
        await db.update(users).set({ openId }).where(eq(users.id, user.id));
      }

      const sessionDuration = input.locationSlug ? 15 * 60 * 1000 : ONE_YEAR_MS;
      const sessionToken = await sdk.createSessionToken(openId, {
        name: user.name || "",
        expiresInMs: sessionDuration,
      });

      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(COOKIE_NAME, sessionToken, {
        ...cookieOptions,
        maxAge: sessionDuration,
      });

      // Set session cookie with organization context
      const sessionData = {
        userId: user.id,
        email: user.email!,
        name: user.name!,
        role: user.role,
        // If single org, set it as current; otherwise let user select
        currentOrganizationId:
          orgMemberships.length === 1 ? orgMemberships[0].organizationId : null,
      };

      ctx.res.cookie("session", JSON.stringify(sessionData), {
        ...cookieOptions,
        maxAge: sessionDuration,
      });

      return {
        success: true,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        },
        organizations: orgMemberships.map(om => ({
          id: om.organizationId,
          name: om.organizationName,
          role: om.role,
        })),
      };
    }),

  // PIN values belong to a school, not a user. They cannot establish an
  // account session. Only verified credentials can sign in at a kiosk.
});
