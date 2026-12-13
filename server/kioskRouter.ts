import { z } from "zod";
import { publicProcedure, orgScopedProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { eq, and, gte } from "drizzle-orm";
import { activeKiosk, checkVisitRate, normalizeKioskPhone } from "./kioskAccess";
import { locations, students, studentAttendance } from "../drizzle/schema";

// Kiosk settings schema
const kioskSettingsSchema = z.object({
  theme: z.enum(["default", "modern", "minimal", "bold"]).default("default"),
  appearance: z.object({
    accentColor: z.string().default("#ef4444"), // red-500
    logoLight: z.string().optional(),
    logoDark: z.string().optional(),
    headline: z.string().default("Welcome to Training"),
    subtext: z.string().default("Sign in or get started below"),
    backgroundImageUrl: z.string().optional(), // S3 URL for custom background
    backgroundIntensity: z.number().min(0).max(100).default(70),
    backgroundBlur: z.number().min(0).max(10).default(3),
  }),
  behavior: z.object({
    showMemberLogin: z.boolean().default(true),
    showNewStudent: z.boolean().default(true),
    idleTimeout: z.number().min(10).max(300).default(30), // seconds
    autoReturn: z.boolean().default(true),
    kaiEnrollment: z.boolean().default(false),
    facialRecognition: z.boolean().default(false), // future feature
  }),
});

export type KioskSettings = z.infer<typeof kioskSettingsSchema>;

// Default kiosk settings
export const defaultKioskSettings: KioskSettings = {
  theme: "default",
  appearance: {
    accentColor: "#ef4444",
    headline: "Welcome to Training",
    subtext: "Sign in or get started below",
    backgroundImageUrl: undefined, // Will use default white background if not set
    backgroundIntensity: 0, // No overlay by default
    backgroundBlur: 0, // No blur by default
  },
  behavior: {
    showMemberLogin: true,
    showNewStudent: true,
    idleTimeout: 60, // 60 seconds default
    autoReturn: true,
    kaiEnrollment: false,
    facialRecognition: false,
  },
};

// Generate slug from location name
function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const kioskRouter = router({
  /**
   * Get kiosk settings for a location (admin only)
   */
  getKioskSettings: orgScopedProcedure
    .input(z.object({ locationId: z.number() }))
    .query(async ({ ctx, input }) => {
      if (!ctx.db) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database not available",
        });
      }

      const location = await ctx.db
        .select()
        .from(locations)
        .where(and(eq(locations.id, input.locationId),eq(locations.organizationId,ctx.currentOrganizationId)))
        .limit(1);

      if (!location || location.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Location not found",
        });
      }

      const loc = location[0];
      let settings = defaultKioskSettings;

      if (loc.kioskSettings) {
        try {
          const parsed = JSON.parse(loc.kioskSettings);
          // Validate and merge with defaults to ensure all required fields exist
          settings = kioskSettingsSchema.parse(parsed);
        } catch (e) {
          console.error("Failed to parse kiosk settings:", e);
          // Use defaults if parsing or validation fails
          settings = defaultKioskSettings;
        }
      }

      return {
        locationId: loc.id,
        locationName: loc.name,
        kioskEnabled: loc.kioskEnabled === 1,
        kioskSlug: loc.kioskSlug,
        kioskUrl: loc.kioskSlug
          ? `${process.env.VITE_APP_URL || ""}/kiosk/${loc.kioskSlug}`
          : null,
        settings,
      };
    }),

  /**
   * Update kiosk settings for a location (admin only)
   */
  updateKioskSettings: orgScopedProcedure
    .input(
      z.object({
        locationId: z.number(),
        kioskEnabled: z.boolean(),
        settings: kioskSettingsSchema,
      })
    )
    .mutation(async ({ ctx, input }) => {
      console.log('[TRUTH_TRACE] updateKioskSettings SAVE INPUT:', JSON.stringify(input, null, 2));
      
      if (!ctx.db) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database not available",
        });
      }

      // Get location to generate slug if needed
      const location = await ctx.db
        .select()
        .from(locations)
        .where(and(eq(locations.id, input.locationId),eq(locations.organizationId,ctx.currentOrganizationId)))
        .limit(1);

      if (!location || location.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Location not found",
        });
      }

      const loc = location[0];
      let slug = loc.kioskSlug;

      // Generate slug if enabling kiosk and no slug exists
      if (input.kioskEnabled && !slug) {
        slug = generateSlug(loc.name);
        
        // Check if slug already exists
        const existing = await ctx.db
          .select()
          .from(locations)
          .where(eq(locations.kioskSlug, slug))
          .limit(1);

        if (existing && existing.length > 0) {
          // Add location ID to make it unique
          slug = `${slug}-${input.locationId}`;
        }
      }

      // Update location
      const settingsJson = JSON.stringify(input.settings);
      console.log('[TRUTH_TRACE] updateKioskSettings - About to save to DB:', { locationId: input.locationId, kioskEnabled: input.kioskEnabled, settingsJson: settingsJson });
      
      await ctx.db
        .update(locations)
        .set({
          kioskEnabled: input.kioskEnabled ? 1 : 0,
          kioskSlug: slug,
          kioskSettings: settingsJson,
          updatedAt:new Date().toISOString(),
        })
        .where(and(eq(locations.id, input.locationId),eq(locations.organizationId,ctx.currentOrganizationId)));

      const result = {
        success: true,
        kioskSlug: slug,
        kioskUrl: slug
          ? `${process.env.VITE_APP_URL || ""}/kiosk/${slug}`
          : null,
      };
      
      console.log('[TRUTH_TRACE] updateKioskSettings SAVE RESULT:', JSON.stringify(result));
      return result;
    }),

  /**
   * Get kiosk runtime data with classes and students (public)
   * Fetches real-time data for the kiosk display
   */
  getKioskData: publicProcedure
    .input(z.object({ slug: z.string() }))
    .query(async ({ ctx, input }) => {
      if (!ctx.db) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database not available",
        });
      }

      const location = await ctx.db
        .select()
        .from(locations)
        .where(eq(locations.kioskSlug, input.slug))
        .limit(1);

      if (!location || location.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Kiosk not found",
        });
      }

      const loc = location[0];

      if (loc.kioskEnabled !== 1) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Kiosk is disabled for this location",
        });
      }

      // Fetch upcoming classes for this location
      const { classes: classesTable, classEnrollments } = await import("../drizzle/schema");
      const { and, gte } = await import("drizzle-orm");
      
      const upcomingClasses = await ctx.db
        .select()
        .from(classesTable)
        .where(
          and(
            eq(classesTable.locationId, loc.id),
            eq(classesTable.isActive, 1)
          )
        )
        .limit(5);

      // Get today's focus (from class descriptions or announcements)
      const todaysFocus = upcomingClasses
        .slice(0, 3)
        .map(c => c.name)
        .filter(Boolean);

      return {
        locationId: loc.id,
        locationName: loc.name,
        locationAddress: loc.address,
        upcomingClasses: upcomingClasses.map(c => ({
          id: c.id,
          name: c.name,
          time: c.startTime,
          instructor: c.instructor,
          capacity: c.capacity,
        })),
        todaysFocus,
        nextClass: upcomingClasses[0] ? {
          name: upcomingClasses[0].name,
          time: upcomingClasses[0].startTime,
          minutesUntil: null,
        } : null,
      };
    }),

  /**
   * Get kiosk runtime configuration by slug (public)
   */
  getKioskRuntime: publicProcedure
    .input(z.object({ slug: z.string() }))
    .query(async ({ ctx, input }) => {
      if (!ctx.db) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database not available",
        });
      }

      const location = await ctx.db
        .select()
        .from(locations)
        .where(eq(locations.kioskSlug, input.slug))
        .limit(1);

      if (!location || location.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Kiosk not found",
        });
      }

      const loc = location[0];

      if (loc.kioskEnabled !== 1) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Kiosk is disabled for this location",
        });
      }

      let settings = defaultKioskSettings;

      if (loc.kioskSettings) {
        try {
          const parsed = JSON.parse(loc.kioskSettings);
          // Validate and merge with defaults to ensure all required fields exist
          settings = kioskSettingsSchema.parse(parsed);
        } catch (e) {
          console.error("Failed to parse kiosk settings:", e);
          // Use defaults if parsing or validation fails
          settings = defaultKioskSettings;
        }
      }

      return {
        locationId: loc.id,
        locationName: loc.name,
        locationAddress: loc.address,
        settings,
      };
    }),

  /**
   * List all locations with kiosk status (admin only)
   */
  listLocations: orgScopedProcedure.query(async ({ ctx }) => {
    if (!ctx.db) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Database not available",
      });
    }

    const allLocations = await ctx.db
      .select({
        id: locations.id,
        name: locations.name,
        address: locations.address,
        kioskEnabled: locations.kioskEnabled,
        kioskSlug: locations.kioskSlug,
      })
      .from(locations)
      .where(and(eq(locations.isActive, 1),eq(locations.organizationId,ctx.currentOrganizationId)));

    return allLocations.map((loc) => ({
      ...loc,
      kioskEnabled: loc.kioskEnabled === 1,
      kioskUrl: loc.kioskSlug
        ? `${process.env.VITE_APP_URL || ""}/kiosk/${loc.kioskSlug}`
        : null,
    }));
  }),

  /**
   * Get all preset backgrounds
   */
  getPresetBackgrounds: publicProcedure.query(async ({ ctx }) => {
    const { getPresetBackgrounds } = await import("./db");
    const backgrounds = await getPresetBackgrounds();
    return backgrounds;
  }),

  /**
   * Get public preset backgrounds from /client/public folder
   * Returns curated list of images suitable for kiosk backgrounds
   */
  getPublicPresetBackgrounds: publicProcedure
    .input(z.void())
    .query(async ({ ctx }) => {
    // Curated list of preset backgrounds from public folder
    const presets = [
      // Training & Martial Arts
      {
        key: 'martial-arts-class',
        label: 'Martial Arts Class',
        imageUrl: '/martial-arts-class.jpg',
        category: 'training',
      },
      {
        key: 'hero-martial-arts',
        label: 'Hero Martial Arts',
        imageUrl: '/hero-martial-arts.jpg',
        category: 'training',
      },
      {
        key: 'taekwondo-class',
        label: 'Taekwondo Class',
        imageUrl: '/taekwondo-class.jpg',
        category: 'training',
      },
      {
        key: 'kids-martial-arts',
        label: 'Kids Martial Arts',
        imageUrl: '/kids-martial-arts.jpeg',
        category: 'training',
      },
      {
        key: 'belt-ceremony',
        label: 'Belt Ceremony',
        imageUrl: 'https://files.manuscdn.com/user_upload_by_module/session_file/310419663031545745/uYEOkKpvvrKpVZSd.jpg',
        category: 'events',
      },
      // Wellness & Yoga
      {
        key: 'yoga-class',
        label: 'Yoga Class',
        imageUrl: 'https://files.manuscdn.com/user_upload_by_module/session_file/310419663031545745/GdoSQiQBsJYnSmYP.jpg',
        category: 'wellness',
      },
      {
        key: 'yoga-studio-interior',
        label: 'Yoga Studio Interior',
        imageUrl: '/yoga-studio-interior.jpg',
        category: 'wellness',
      },
      {
        key: 'yoga-studio-modern',
        label: 'Modern Yoga Studio',
        imageUrl: '/yoga-studio-modern.jpg',
        category: 'wellness',
      },
      // Fitness
      {
        key: 'fitness-gym-interior',
        label: 'Fitness Gym',
        imageUrl: 'https://files.manuscdn.com/user_upload_by_module/session_file/310419663031545745/LdvGiMXAKXQpZGqZ.jpg',
        category: 'fitness',
      },
      {
        key: 'personal-training',
        label: 'Personal Training',
        imageUrl: '/personal-training.jpg',
        category: 'fitness',
      },
      {
        key: 'fitness-hiit-class',
        label: 'HIIT Class',
        imageUrl: 'https://files.manuscdn.com/user_upload_by_module/session_file/310419663031545745/OoAIOWSzzrtOeGct.png',
        category: 'fitness',
      },
      {
        key: 'fitness-group-class',
        label: 'Group Fitness Class',
        imageUrl: '/fitness-group-class.webp',
        category: 'fitness',
      },
      {
        key: 'fitness-class',
        label: 'Fitness Class',
        imageUrl: '/fitness-class.webp',
        category: 'fitness',
      },
      // Ambiance & Environment
      {
        key: 'env-zen-bamboo',
        label: 'Zen Bamboo',
        imageUrl: 'https://files.manuscdn.com/user_upload_by_module/session_file/310419663031545745/DAMSUsdbzODERGTZ.jpg',
        category: 'ambiance',
      },
      {
        key: 'env-modern-white',
        label: 'Modern White',
        imageUrl: 'https://files.manuscdn.com/user_upload_by_module/session_file/310419663031545745/ZsouCVeOgEIjYUOk.jpg',
        category: 'ambiance',
      },
      {
        key: 'env-luxury-dojo',
        label: 'Luxury Dojo',
        imageUrl: 'https://files.manuscdn.com/user_upload_by_module/session_file/310419663031545745/synbACcAtcrjANvY.jpg',
        category: 'ambiance',
      },
      {
        key: 'env-neon-dojo',
        label: 'Neon Dojo',
        imageUrl: 'https://files.manuscdn.com/user_upload_by_module/session_file/310419663031545745/ZBpYBQPXaEIVcTIs.jpg',
        category: 'ambiance',
      },
      {
        key: 'env-samurai-dojo',
        label: 'Samurai Dojo',
        imageUrl: 'https://files.manuscdn.com/user_upload_by_module/session_file/310419663031545745/AAtHwKyLeHXmdqPs.jpg',
        category: 'ambiance',
      },
      // Welcome Screens
      {
        key: 'kiosk-welcome-bg',
        label: 'Kiosk Welcome',
        imageUrl: '/kiosk-welcome-bg.jpg',
        category: 'welcome',
      },
      {
        key: 'login-hero-dojoflow',
        label: 'DojoFlow Hero',
        imageUrl: 'https://files.manuscdn.com/user_upload_by_module/session_file/310419663031545745/pZRidNalhhnGhhfJ.jpg',
        category: 'welcome',
      },
    ];
    return presets;
  }),

  /**
   * Get location background with fallback logic
   */
  getLocationBackground: orgScopedProcedure
    .input(z.object({ locationId: z.number() }))
    .query(async ({ ctx, input }) => {
      const [site] = ctx.db ? await ctx.db.select({id:locations.id}).from(locations).where(and(eq(locations.organizationId,ctx.currentOrganizationId),eq(locations.id,input.locationId))).limit(1) : [];
      if(!site) throw new TRPCError({code:"NOT_FOUND"});
      const { getLocationBackgroundWithFallback } = await import("./db");
      console.log('[TRUTH_TRACE] getLocationBackground query - locationId:', input.locationId);
      const background = await getLocationBackgroundWithFallback(input.locationId);
      console.log('[TRUTH_TRACE] getLocationBackground query - RETURNING background:', JSON.stringify(background));
      return background;
    }),

  /**
   * Update location background settings (protected)
   */
  updateLocationBackground: orgScopedProcedure
    .input(
      z.object({
        locationId: z.number(),
        source: z.enum(["preset", "custom"]),
        presetKey: z.string().optional().nullable(),
        customUrl: z.string().optional().nullable(),
        blur: z.number().min(0).max(24).optional(),
        dim: z.number().min(0).max(70).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const [site] = ctx.db ? await ctx.db.select({id:locations.id}).from(locations).where(and(eq(locations.organizationId,ctx.currentOrganizationId),eq(locations.id,input.locationId))).limit(1) : [];
      if(!site) throw new TRPCError({code:"NOT_FOUND"});
      if (!ctx.user) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "User not authenticated",
        });
      }

      const { updateLocationBackground } = await import("./db");
      const success = await updateLocationBackground(input.locationId, {
        source: input.source,
        presetKey: input.presetKey,
        customUrl: input.customUrl,
        blur: input.blur ?? 0,
        dim: input.dim ?? 0,
      });

      if (!success) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to update background settings",
        });
      }

      return { success: true, message: "Background updated successfully" };
    }),

  /**
   * Upload custom background image
   */
  uploadCustomBackground: orgScopedProcedure
    .input(
      z.object({
        locationId: z.number(),
        fileData: z.string(), // base64 encoded
        fileName: z.string(),
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const [site] = ctx.db ? await ctx.db.select({id:locations.id}).from(locations).where(and(eq(locations.organizationId,ctx.currentOrganizationId),eq(locations.id,input.locationId))).limit(1) : [];
      if(!site) throw new TRPCError({code:"NOT_FOUND"});
      if (!ctx.user) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "User not authenticated",
        });
      }

      try {
        // Import storage utilities
        const { storagePut } = await import("./storage");

        // Decode base64 and convert to buffer
        const buffer = Buffer.from(input.fileData, "base64");

        // Validate file size (5-8MB)
        const maxSize = 8 * 1024 * 1024; // 8MB
        if (buffer.length > maxSize) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "File size exceeds 8MB limit",
          });
        }

        // Generate unique file key
        const timestamp = Date.now();
        const randomSuffix = Math.random().toString(36).substring(7);
        const fileKey = `kiosk-backgrounds/location-${input.locationId}/${timestamp}-${randomSuffix}.jpg`;

        // Upload to S3
        const { url } = await storagePut(fileKey, buffer, input.mimeType);

        // Update location background settings
        const { updateLocationBackground } = await import("./db");
        const success = await updateLocationBackground(input.locationId, {
          source: "custom",
          customUrl: url,
          blur: 0,
          dim: 0,
        });

        if (!success) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to save background settings",
          });
        }

        return { success: true, url, message: "Background uploaded successfully" };
      } catch (error) {
        console.error("[kioskRouter] uploadCustomBackground error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: error instanceof Error ? error.message : "Failed to upload background",
        });
      }
    }),

  /**
   * Upload background image and save to appearance settings
   */
  uploadBackgroundImage: orgScopedProcedure
    .input(
      z.object({
        locationId: z.number(),
        fileData: z.string(), // base64 encoded
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const [site] = ctx.db ? await ctx.db.select({id:locations.id}).from(locations).where(and(eq(locations.organizationId,ctx.currentOrganizationId),eq(locations.id,input.locationId))).limit(1) : [];
      if(!site) throw new TRPCError({code:"NOT_FOUND"});
      if (!ctx.user) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "User not authenticated",
        });
      }

      try {
        const { storagePut } = await import("./storage");
        const { updateKioskSettings } = await import("./db");

        // Decode base64 and convert to buffer
        const buffer = Buffer.from(input.fileData, "base64");

        // Validate file size (8MB max)
        const maxSize = 8 * 1024 * 1024;
        if (buffer.length > maxSize) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "File size exceeds 8MB limit",
          });
        }

        // Generate unique file key
        const timestamp = Date.now();
        const randomSuffix = Math.random().toString(36).substring(7);
        const fileKey = `kiosk-backgrounds/location-${input.locationId}/${timestamp}-${randomSuffix}.jpg`;

        // Upload to S3
        const { url } = await storagePut(fileKey, buffer, input.mimeType);

        // Location kiosks still use appearance.backgroundImageUrl. The shared
        // helper merges this legacy patch alongside newer device settings.
        const patch: Parameters<typeof updateKioskSettings>[1] & {
          appearance: Pick<KioskSettings["appearance"], "backgroundImageUrl">;
        } = { appearance: { backgroundImageUrl: url } };
        const success = await updateKioskSettings(input.locationId, patch);

        if (!success) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to save background settings",
          });
        }

        return { success: true, url, message: "Background image uploaded successfully" };
      } catch (error) {
        console.error("[kioskRouter] uploadBackgroundImage error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: error instanceof Error ? error.message : "Failed to upload background image",
        });
      }
    }),

  // A front desk visit is not evidence that a scheduled class was completed.
  // Never send a student directory or matching personal data to a public device.
  checkInStudent: publicProcedure.input(z.object({
    slug:z.string().trim().min(1).max(255),
    firstName:z.string().trim().min(1).max(100),
    phone:z.string().trim().max(24).regex(/^[+() .0-9-]+$/)
  })).mutation(async ({ctx,input})=>{
    checkVisitRate(ctx.req.ip||"unknown");
    const denied=()=>new TRPCError({code:"BAD_REQUEST",message:"Could not confirm check-in. Ask the front desk for help."});
    if(!ctx.db) throw new TRPCError({code:"SERVICE_UNAVAILABLE"});
    const kiosk=await activeKiosk(ctx.db,input.slug);
    const phone=normalizeKioskPhone(input.phone);
    if(!phone) throw denied();
    return ctx.db.transaction(async tx=>{
      const candidates=await tx.select({id:students.id,phone:students.phone,guardianPhone:students.guardianPhone})
        .from(students).where(and(eq(students.organizationId,kiosk.organizationId),
          eq(students.status,"Active"),eq(students.firstName,input.firstName))).limit(101).for("update");
      if(candidates.length>100) throw denied();
      const matching=candidates.filter(s=>[normalizeKioskPhone(s.phone),normalizeKioskPhone(s.guardianPhone)].includes(phone));
      if(matching.length!==1) throw denied();
      const studentId=matching[0].id;
      const now=Date.now();
      const timestamp=(time:number)=>new Date(time).toISOString().slice(0,19).replace("T"," ");
      const [recent]=await tx.select({id:studentAttendance.id}).from(studentAttendance)
        .where(and(eq(studentAttendance.studentId,studentId),eq(studentAttendance.status,"attended"),
          gte(studentAttendance.checkedInAt,timestamp(now-180000)))).limit(1);
      if(!recent){
        const [result]=await tx.insert(studentAttendance).values({studentId,className:"Front desk visit",
          status:"attended",isQualified:0,classDate:timestamp(now),checkedInAt:timestamp(now),location:kiosk.locationName});
        if(!result.insertId) throw denied();
      }
      return {success:true};
    });
  }),

  removeCustomBackground: orgScopedProcedure
    .input(z.object({ locationId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const [site] = ctx.db ? await ctx.db.select({id:locations.id}).from(locations).where(and(eq(locations.organizationId,ctx.currentOrganizationId),eq(locations.id,input.locationId))).limit(1) : [];
      if(!site) throw new TRPCError({code:"NOT_FOUND"});
      if (!ctx.user) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "User not authenticated",
        });
      }

      const { removeCustomBackground } = await import("./db");
      const success = await removeCustomBackground(input.locationId);

      if (!success) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to remove custom background",
        });
      }

      return { success: true, message: "Custom background removed" };
    }),

  /**
   * Get a specific kiosk by ID
   */
  getKiosk: orgScopedProcedure
    .input(z.object({ kioskId: z.number() }))
    .query(async ({ ctx, input }) => {
      if (!ctx.db) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database not available",
        });
      }

      const { kiosks } = await import("../drizzle/schema");
      const kiosk = await ctx.db
        .select()
        .from(kiosks)
        .where(and(eq(kiosks.id, input.kioskId),eq(kiosks.organizationId,ctx.currentOrganizationId)))
        .limit(1);

      if (!kiosk || kiosk.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Kiosk not found",
        });
      }

      const k = kiosk[0];
      let config = {};

      if (k.config) {
        try {
          config = JSON.parse(k.config);
        } catch (e) {
          console.error("Failed to parse kiosk config:", e);
          config = {};
        }
      }

      return {
        id: k.id,
        organizationId: k.organizationId,
        locationId: k.locationId,
        name: k.name,
        slug: k.slug,
        isActive: k.isActive === 1,
        config,
        createdAt: k.createdAt,
        updatedAt: k.updatedAt,
      };
    }),
});
