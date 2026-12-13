import { z } from "zod";
import { billingOwnerProcedure as manageSchool } from "./commerceAccess";
import { router, orgScopedProcedure } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { getSchoolProfile, upsertSchoolProfile, updateSchoolLogo } from "./schoolProfileDb";

// Validation schema for school profile
const schoolProfileSchema = z.object({
  schoolName: z.string().trim().min(1, "School name is required").max(255),
  displayName: z.string().max(255).optional().nullable(),
  tagline: z.string().max(500).optional().nullable(),
  phone: z.string().max(50).optional().nullable(),
  email: z.string().email("Invalid email address").max(255).optional().nullable().or(z.literal("")),
  website: z.string().url("Invalid website URL").max(500).optional().nullable().or(z.literal("")),
  addressStreet: z.string().max(255).optional().nullable(),
  addressCity: z.string().max(100).optional().nullable(),
  addressState: z.string().max(100).optional().nullable(),
  addressPostal: z.string().max(20).optional().nullable(),
  addressCountry: z.string().max(100).optional().nullable(),
  logoLightUrl: z.string().optional().nullable(),
  logoDarkUrl: z.string().optional().nullable(),
  logoIconLightUrl: z.string().optional().nullable(),
  logoIconDarkUrl: z.string().optional().nullable(),
  brandColorPrimary: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Invalid hex color").optional().nullable(),
  brandColorSecondary: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Invalid hex color").optional().nullable(),
  brandColorTertiary: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Invalid hex color").optional().nullable(),
  timezone: z.string().max(100).optional().nullable(),
  currency: z.string().max(10).optional().nullable(),
});

export const schoolProfileRouter = router({
  /**
   * Get the current organization's school profile
   * Creates an empty profile if none exists
   */
  get: orgScopedProcedure
    .query(async ({ ctx }) => {
      try {
        const profile = await getSchoolProfile(ctx.currentOrganizationId);
        return profile;
      } catch (error: any) {
        console.error("[SchoolProfile] Error getting profile:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to get school profile",
        });
      }
    }),

  /**
   * Update the current organization's school profile
   */
  upsert: manageSchool
    .input(schoolProfileSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        // Clean up empty strings to null for optional URL fields
        const cleanedInput = {
          ...input,
          email: input.email === "" ? null : input.email,
          website: input.website === "" ? null : input.website,
        };
        
        const profile = await upsertSchoolProfile(ctx.currentOrganizationId, cleanedInput);
        return profile;
      } catch (error: any) {
        console.error("[SchoolProfile] Error upserting profile:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to save school profile. Check the time zone and try again.",
        });
      }
    }),

  /**
   * Update logo URL for the school profile
   */
  updateLogo: manageSchool
    .input(z.object({
      type: z.enum(["light", "dark", "icon-light", "icon-dark"]),
      url: z.string().nullable(),
    }))
    .mutation(async ({ ctx, input }) => {
      try {
        const profile = await updateSchoolLogo(
          ctx.currentOrganizationId,
          input.type,
          input.url
        );
        return profile;
      } catch (error: any) {
        console.error("[SchoolProfile] Error updating logo:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to update logo",
        });
      }
    }),

  /**
   * Update chat customization settings
   */
  updateChatSettings: manageSchool
    .input(z.object({
      chatUseFullLogo: z.boolean(),
      chatWelcomeMessage: z.string().nullable(),
    }))
    .mutation(async ({ ctx, input }) => {
      try {
        const db = ctx.db;
        if (!db) throw new Error("School unavailable");
        const { schoolProfiles } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");

        // Update the school profile with chat settings
        await db.update(schoolProfiles)
          .set({
            chatUseFullLogo: input.chatUseFullLogo,
            chatWelcomeMessage: input.chatWelcomeMessage,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(schoolProfiles.organizationId, ctx.currentOrganizationId));

        // Return the updated profile
        const profile = await getSchoolProfile(ctx.currentOrganizationId);
        return profile;
      } catch (error: any) {
        console.error("[SchoolProfile] Error updating chat settings:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to update chat settings",
        });
      }
    }),

  /**
   * Get list of common timezones
   */
  getTimezones: orgScopedProcedure
    .query(async () => {
      // Return common timezones
      return [
        { value: "America/New_York", label: "Eastern Time (US & Canada)" },
        { value: "America/Chicago", label: "Central Time (US & Canada)" },
        { value: "America/Denver", label: "Mountain Time (US & Canada)" },
        { value: "America/Los_Angeles", label: "Pacific Time (US & Canada)" },
        { value: "America/Anchorage", label: "Alaska" },
        { value: "Pacific/Honolulu", label: "Hawaii" },
        { value: "America/Phoenix", label: "Arizona" },
        { value: "America/Toronto", label: "Toronto" },
        { value: "America/Vancouver", label: "Vancouver" },
        { value: "Europe/London", label: "London" },
        { value: "Europe/Paris", label: "Paris" },
        { value: "Europe/Berlin", label: "Berlin" },
        { value: "Asia/Tokyo", label: "Tokyo" },
        { value: "Asia/Shanghai", label: "Shanghai" },
        { value: "Asia/Singapore", label: "Singapore" },
        { value: "Australia/Sydney", label: "Sydney" },
        { value: "Australia/Melbourne", label: "Melbourne" },
        { value: "Pacific/Auckland", label: "Auckland" },
      ];
    }),
});
