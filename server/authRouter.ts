import { router, protectedProcedure, publicProcedure } from "./_core/trpc";
import { getDb } from "./db";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { organizationUsers, organizations, users } from "../drizzle/schema";
import { eq, and } from "drizzle-orm";
import { getSessionCookieOptions } from "./_core/cookies";
import { storagePut } from "./storage";

/**
 * Authentication Router
 * 
 * Provides endpoints for user authentication and profile management
 */
export const authRouter = router({
  /**
   * Get current authenticated user
   * Returns user profile with role information and active organization
   */
  getCurrentUser: publicProcedure.query(async ({ ctx }) => {
    if (!ctx.user) return null;
    const user = ctx.user;
    
    if (!user) {
      throw new Error("User not found");
    }

    const activeOrgId = ctx.currentOrganizationId;
    const memberships = ctx.db ? await ctx.db.select({
      id: organizations.id, name: organizations.name, role: organizationUsers.role
    }).from(organizationUsers).innerJoin(organizations,eq(organizations.id,organizationUsers.organizationId))
      .where(eq(organizationUsers.userId,user.id)) : [];
    return {
      organizations: memberships,
      id: user.id,
      openId: user.openId,
      name: user.name,
      email: user.email,
      role: user.role,
      organizationRole: ctx.organizationRole,
      globalRole: user.globalRole,
      phone: user.phone,
      bio: user.bio,
      photoUrl: user.photoUrl,
      photoUrlSmall: user.photoUrlSmall,
      createdAt: user.createdAt,
      lastSignedIn: user.lastSignedIn,
      activeOrgId,
    };
  }),

  /**
   * Select active organization for multi-org users
   * Updates session cookie with selected organization
   */
  selectOrganization: protectedProcedure
    .input(
      z.object({
        organizationId: z.number(),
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

      // Verify user has access to this organization
      const [membership] = await db
        .select({
          role: organizationUsers.role,
          organizationName: organizations.name,
        })
        .from(organizationUsers)
        .innerJoin(organizations, eq(organizationUsers.organizationId, organizations.id))
        .where(
          and(
            eq(organizationUsers.userId, ctx.user.id),
            eq(organizationUsers.organizationId, input.organizationId)
          )
        )
        .limit(1);

      if (!membership) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "You do not have access to this organization",
        });
      }

      // Update session cookie with selected organization
      const sessionData = {
        userId: ctx.user.id,
        email: ctx.user.email,
        name: ctx.user.name,
        role: ctx.user.role,
        currentOrganizationId: input.organizationId,
      };

      ctx.res.cookie("session", JSON.stringify(sessionData), getSessionCookieOptions(ctx.req));

      return {
        success: true,
        organizationId: input.organizationId,
        organizationName: membership.organizationName,
        role: membership.role,
      };
    }),

  /**
   * Update user profile
   * Allows users to update their name, email, phone, and bio
   */
  updateProfile: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1, "Name is required").optional(),
        email: z.string().email("Invalid email address").optional(),
        phone: z.string().optional(),
        bio: z.string().max(160, "Bio must be 160 characters or less").optional(),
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

      // Check if email is being changed and if it's already taken
      if (input.email) {
        const [existingUser] = await db
          .select()
          .from(users)
          .where(eq(users.email, input.email))
          .limit(1);

        if (existingUser && existingUser.id !== ctx.user.id) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "This email is already in use",
          });
        }
      }

      // Update user profile
      await db
        .update(users)
        .set({
          ...(input.name !== undefined && { name: input.name }),
          ...(input.email !== undefined && input.email !== ctx.user.email && { email: input.email, emailVerified: 0 }),
          ...(input.phone !== undefined && { phone: input.phone }),
          ...(input.bio !== undefined && { bio: input.bio }),
          updatedAt:new Date().toISOString(),
        })
        .where(eq(users.id, ctx.user.id));

      // Fetch updated user
      const [updatedUser] = await db.select().from(users).where(eq(users.id, ctx.user.id)).limit(1);

      if (!updatedUser) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to fetch updated user",
        });
      }

      return {
        success: true,
        user: {
          id: updatedUser.id,
          openId: updatedUser.openId,
          name: updatedUser.name,
          email: updatedUser.email,
          phone: updatedUser.phone,
          bio: updatedUser.bio,
          role: updatedUser.role,
        },
      };
    }),

  /**
   * Upload profile picture
   * Accepts base64 encoded image and uploads to S3
   */
  uploadProfilePicture: protectedProcedure
    .input(
      z.object({
        imageData: z.string(), // base64 encoded image
        mimeType: z.string(),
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

      try {
        // Validate MIME type
        const validMimeTypes = ['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp'];
        if (!validMimeTypes.includes(input.mimeType)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Invalid image format. Supported formats: JPG, PNG, HEIC, WebP",
          });
        }

        // Remove data URL prefix if present
        const base64Data = input.imageData.replace(/^data:image\/\w+;base64,/, "");

        // Validate base64 data size (max 5MB for profile photos)
        const maxSizeBytes = 5 * 1024 * 1024; // 5MB
        const estimatedSize = Math.ceil(base64Data.length * 0.75); // base64 is ~33% larger than binary
        if (estimatedSize > maxSizeBytes) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Photo is too large. Maximum size is 5MB. Please use a smaller image or reduce quality.",
          });
        }

        // Use image/jpeg for HEIC/HEIF since the frontend converts them to JPEG
        const effectiveMimeType = input.mimeType.includes('heic') || input.mimeType.includes('heif') 
          ? 'image/jpeg' 
          : input.mimeType;

        // Convert base64 to Buffer and upload to S3 storage
        const imageBuffer = Buffer.from(base64Data, 'base64');
        const ext = effectiveMimeType.split('/')[1] || 'jpg';
        const storageKey = `profile-photos/${ctx.user.id}-${Date.now()}.${ext}`;

        let photoUrl: string;
        try {
          const uploadResult = await storagePut(storageKey, imageBuffer, effectiveMimeType);
          photoUrl = uploadResult.url;
          console.log(`[Profile Photo Upload] User ${ctx.user.id}: Photo uploaded to S3 at ${photoUrl} (${Math.round(estimatedSize / 1024)}KB)`);
        } catch (storageError) {
          console.error('[Profile Photo Upload] S3 upload failed, falling back to data URL:', storageError);
          // Fallback: store as data URL (may fail for large images on varchar(500) columns)
          photoUrl = `data:${effectiveMimeType};base64,${base64Data}`;
        }

        // Update user record with the photo URL (S3 URL is short; data URL fallback may be large)
        await db
          .update(users)
          .set({
            photoUrl: photoUrl,
            photoUrlSmall: photoUrl,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(users.id, ctx.user.id));

        return {
          success: true,
          photoUrl,
        };
      } catch (error) {
        console.error("Error uploading profile picture:", error);
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to upload profile picture",
        });
      }
    }),

  /**
   * Delete profile picture
   * Removes profile picture from user account
   */
  deleteProfilePicture: protectedProcedure.mutation(async ({ ctx }) => {
    const db = await getDb();
    if (!db) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Database connection failed",
      });
    }

    // Update user record to remove photo URLs
    await db
      .update(users)
      .set({
        photoUrl: null,
        photoUrlSmall: null,
        updatedAt:new Date().toISOString(),
      })
      .where(eq(users.id, ctx.user.id));

    return {
      success: true,
    };
  }),
});
