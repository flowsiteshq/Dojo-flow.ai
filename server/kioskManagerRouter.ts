import { platformCatalogProcedure } from "./commerceAccess";
import { TRPCError } from '@trpc/server';
import { eq, and } from 'drizzle-orm';
import { z } from 'zod';
import { locations, kioskLocations, kiosks } from '../drizzle/schema';
import { getDb } from './db';
import { router, protectedProcedure, publicProcedure, orgScopedProcedure } from './_core/trpc';

// Default kiosk settings
const DEFAULT_SETTINGS = {
  theme: { accentColor: '#ef4444', fontFamily: 'Inter' },
  content: {
    headline: 'Welcome to Training',
    subtext: 'Tap to begin',
    tileLeft: { title: 'Check In', subtitle: 'Tap here to check into class', button: 'Check In' },
    tileRight: { title: 'Start Training', subtitle: 'New students start here', button: 'Start Training' },
    infoLeftLabel: 'Next Class',
    infoRightLabel: 'Today\'s Focus'
  },
  layout: { showClock: true, showInfoBar: true },
  background: { type: 'solid', color: '#ffffff', presetKey: null, customUrl: null, blur: 0, dim: 0, fit: 'cover' },
  screensaver: { enabled: true, idleSeconds: 60, message: 'Tap the screen to check-in', showLogo: true }
};

/**
 * Kiosk Manager Router - Handles location and kiosk configuration management
 */
export const kioskManagerRouter = router({
  /**
   * Seed default location if none exist
   */
  seedDefaultLocation: platformCatalogProcedure
    .mutation(async ({ ctx }) => {
      if (!ctx.db || !ctx.currentOrganizationId) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database or organization context not available',
        });
      }

      try {
        // Check if any kiosk locations exist
        const existing = await ctx.db
          .select()
          .from(kioskLocations)
          .limit(1);

        if (existing.length > 0) {
          return { success: true, message: 'Locations already exist' };
        }

        // Create default location
        const result = await ctx.db
          .insert(kioskLocations)
          .values({
            name: 'Main Dojo',
            locationId: null,
            isActive: 1,
            kioskAppearanceDraft: JSON.stringify(DEFAULT_SETTINGS),
            kioskAppearancePublished: JSON.stringify(DEFAULT_SETTINGS),
            kioskAppearanceVersion: 1,
            createdAt: new Date().toISOString().slice(0,19).replace("T"," "),
            updatedAt: new Date().toISOString().slice(0,19).replace("T"," "),
          });

        return {
          success: true,
          message: 'Default location created',
          locationId: Number(result[0].insertId),
        };
      } catch (error) {
        console.error('Error seeding default location:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to seed default location',
        });
      }
    }),

  /**
   * Get all kiosk locations (PUBLIC - for kiosk display)
   */
  getKioskLocations: platformCatalogProcedure
    .query(async ({ ctx }) => {
      if (!ctx.db) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database not available',
        });
      }

      try {
        const result = await ctx.db
          .select()
          .from(kioskLocations)
          .where(eq(kioskLocations.isActive, 1));

        return result.map(loc => ({
          id: loc.id,
          name: loc.name,
          slug: loc.name?.toLowerCase().replace(/\s+/g, '-'),
          isEnabled: loc.isActive,
          createdAt: loc.createdAt,
          updatedAt: loc.updatedAt,
        }));
      } catch (error) {
        console.error('Error fetching kiosk locations:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to fetch kiosk locations',
        });
      }
    }),

  /**
   * Get all locations for the organization (original method)
   */
  getLocations: orgScopedProcedure
    .query(async ({ ctx }) => {
      console.log('[getLocations] START - orgId:', ctx.currentOrganizationId);
      if (!ctx.db || !ctx.currentOrganizationId) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database or organization context not available',
        });
      }

        console.log('[getLocations] Querying locations...');
      try {
        const result = await ctx.db
          .select()
          .from(locations)
          .where(eq(locations.organizationId, ctx.currentOrganizationId));

        return result.map(loc => ({
          id: loc.id,
          name: loc.name,
          address: loc.address,
          city: loc.city,
          state: loc.state,
          zipCode: loc.zipCode,
          isActive: loc.isActive,
          kioskEnabled: loc.kioskEnabled,
          createdAt: loc.createdAt,
          updatedAt: loc.updatedAt,
        }));
      } catch (error) {
        console.error('Error fetching locations:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to fetch locations',
        });
      }
    }),

  /**
   * Get a single location with its kiosk configuration
   */
  getLocation: orgScopedProcedure
    .input(z.object({ locationId: z.number() }))
    .query(async ({ ctx, input }) => {
      if (!ctx.db || !ctx.currentOrganizationId) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database or organization context not available',
        });
      }

      try {
        const location = await ctx.db
          .select()
          .from(locations)
          .where(
            and(
              eq(locations.id, input.locationId),
              eq(locations.organizationId, ctx.currentOrganizationId)
            )
          )
          .limit(1);

        if (!location || location.length === 0) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Location not found',
          });
        }

        return location[0];
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error('Error fetching location:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to fetch location',
        });
      }
    }),

  /**
   * Create a new kiosk location
   */
  createKioskLocation: platformCatalogProcedure
    .input(
      z.object({
        name: z.string().min(1, 'Location name is required'),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!ctx.db) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database not available',
        });
      }

      try {
        const result = await ctx.db
          .insert(kioskLocations)
          .values({
            name: input.name,
            locationId: null,
            isActive: 1,
            kioskAppearanceDraft: JSON.stringify(DEFAULT_SETTINGS),
            kioskAppearancePublished: JSON.stringify(DEFAULT_SETTINGS),
            kioskAppearanceVersion: 1,
            createdAt: new Date().toISOString().slice(0,19).replace("T"," "),
            updatedAt: new Date().toISOString().slice(0,19).replace("T"," "),
          });

        return {
          success: true,
          locationId: Number(result[0].insertId),
          message: 'Kiosk location created successfully',
        };
      } catch (error) {
        console.error('Error creating kiosk location:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to create kiosk location',
        });
      }
    }),

  /**
   * Create a new location (original method)
   */
  createLocation: orgScopedProcedure
    .input(
      z.object({
        name: z.string().min(1, 'Location name is required'),
        address: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        zipCode: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!ctx.db || !ctx.currentOrganizationId) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database or organization context not available',
        });
      }

      try {
        const result = await ctx.db
          .insert(locations)
          .values({
            name: input.name,
            address: input.address,
            city: input.city,
            state: input.state,
            zipCode: input.zipCode,
            organizationId: ctx.currentOrganizationId,
            isActive: 1,
            kioskEnabled: 1,
            createdAt: new Date().toISOString().slice(0,19).replace("T"," "),
            updatedAt: new Date().toISOString().slice(0,19).replace("T"," "),
          });

        return {
          success: true,
          locationId: Number(result[0].insertId),
          message: 'Location created successfully',
        };
      } catch (error) {
        console.error('Error creating location:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to create location',
        });
      }
    }),

  /**
   * Update a kiosk location
   */
  updateLocation: orgScopedProcedure
    .input(
      z.object({
        locationId: z.number(),
        name: z.string().optional(),
        address: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        zipCode: z.string().optional(),
        isActive: z.number().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!ctx.db || !ctx.currentOrganizationId) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database or organization context not available',
        });
      }

      try {
        const updateData: any = {
          updatedAt: new Date().toISOString().slice(0,19).replace("T"," "),
        };

        if (input.name !== undefined) updateData.name = input.name;
        if (input.address !== undefined) updateData.address = input.address;
        if (input.city !== undefined) updateData.city = input.city;
        if (input.state !== undefined) updateData.state = input.state;
        if (input.zipCode !== undefined) updateData.zipCode = input.zipCode;
        if (input.isActive !== undefined) updateData.isActive = input.isActive;

        await ctx.db
          .update(locations)
          .set(updateData)
          .where(
            and(
              eq(locations.id, input.locationId),
              eq(locations.organizationId, ctx.currentOrganizationId)
            )
          );

        return {
          success: true,
          message: 'Location updated successfully',
        };
      } catch (error) {
        console.error('Error updating location:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to update location',
        });
      }
    }),

  /**
   * Delete a kiosk location
   */
  deleteLocation: orgScopedProcedure
    .input(z.object({ locationId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (!ctx.db || !ctx.currentOrganizationId) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database or organization context not available',
        });
      }

      try {
        await ctx.db
          .delete(locations)
          .where(
            and(
              eq(locations.id, input.locationId),
              eq(locations.organizationId, ctx.currentOrganizationId)
            )
          );

        return {
          success: true,
          message: 'Location deleted successfully',
        };
      } catch (error) {
        console.error('Error deleting location:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to delete location',
        });
      }
    }),

  /**
   * Get kiosk configuration by location ID (PUBLIC - for kiosk display)
   */
  getKioskConfig: platformCatalogProcedure
    .input(z.object({ kioskLocationId: z.number().positive() }))
    .query(async ({ ctx, input }) => {
      if (!ctx.db) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database not available',
        });
      }

      // Return null if invalid location ID
      if (input.kioskLocationId <= 0) {
        return null;
      }

      try {
        const config = await ctx.db
          .select()
          .from(kioskLocations)
          .where(eq(kioskLocations.id, input.kioskLocationId))
          .limit(1);

        if (!config || config.length === 0) {
          return null;
        }

        const data = config[0];
        return {
          id: data.id,
          name: data.name,
          slug: data.name?.toLowerCase().replace(/\s+/g, '-'),
          isEnabled: data.isActive,
          draft: data.kioskAppearanceDraft ? JSON.parse(data.kioskAppearanceDraft) : DEFAULT_SETTINGS,
          published: data.kioskAppearancePublished ? JSON.parse(data.kioskAppearancePublished) : DEFAULT_SETTINGS,
          version: data.kioskAppearanceVersion,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      } catch (error) {
        console.error('Error fetching kiosk config:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to fetch kiosk configuration',
        });
      }
    }),

  /**
   * Update kiosk appearance (draft)
   */
  updateKioskAppearance: platformCatalogProcedure
    .input(
      z.object({
        kioskLocationId: z.number(),
        appearance: z.record(z.string(), z.unknown()),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!ctx.db) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database not available',
        });
      }

      try {
        const appearanceJson = JSON.stringify(input.appearance);

        await ctx.db
          .update(kioskLocations)
          .set({
            kioskAppearanceDraft: appearanceJson,
            updatedAt: new Date().toISOString().slice(0,19).replace("T"," "),
          })
          .where(eq(kioskLocations.id, input.kioskLocationId));

        return {
          success: true,
          message: 'Kiosk appearance updated (draft)',
        };
      } catch (error) {
        console.error('Error updating kiosk appearance:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to update kiosk appearance',
        });
      }
    }),

  /**
   * Publish kiosk appearance
   */
  publishKioskAppearance: platformCatalogProcedure
    .input(z.object({ kioskLocationId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (!ctx.db) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database not available',
        });
      }

      try {
        const config = await ctx.db
          .select()
          .from(kioskLocations)
          .where(eq(kioskLocations.id, input.kioskLocationId))
          .limit(1);

        if (!config || config.length === 0) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Kiosk configuration not found',
          });
        }

        const currentConfig = config[0];
        const newVersion = (currentConfig.kioskAppearanceVersion || 1) + 1;

        await ctx.db
          .update(kioskLocations)
          .set({
            kioskAppearancePublished: currentConfig.kioskAppearanceDraft,
            kioskAppearanceVersion: newVersion,
            updatedAt: new Date().toISOString().slice(0,19).replace("T"," "),
          })
          .where(eq(kioskLocations.id, input.kioskLocationId));

        return {
          success: true,
          version: newVersion,
          message: 'Kiosk appearance published successfully',
        };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error('Error publishing kiosk appearance:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to publish kiosk appearance',
        });
      }
    }),

  /**
   * Rename a kiosk location
   */
  renameLocation: platformCatalogProcedure
    .input(z.object({
      locationId: z.number().positive(),
      name: z.string().min(1).max(255),
    }))
    .mutation(async ({ ctx, input }) => {
      if (!ctx.db) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database not available',
        });
      }

      try {
        const [result] = await ctx.db
          .update(kioskLocations)
          .set({
            name: input.name,
            updatedAt: new Date().toISOString().slice(0,19).replace("T"," "),
          })
          .where(eq(kioskLocations.id, input.locationId));

        if (result.affectedRows === 0) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Location not found',
          });
        }

        return { success: true, message: 'Location renamed' };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error('Error renaming location:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to rename location',
        });
      }
    }),

  /**
   * Duplicate a kiosk location with all its settings
   */
  duplicateLocation: platformCatalogProcedure
    .input(z.object({
      locationId: z.number().positive(),
      name: z.string().min(1).max(255),
    }))
    .mutation(async ({ ctx, input }) => {
      if (!ctx.db) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database not available',
        });
      }

      try {
        // Fetch the source location
        const sourceLocation = await ctx.db
          .select()
          .from(kioskLocations)
          .where(eq(kioskLocations.id, input.locationId))
          .limit(1);

        if (sourceLocation.length === 0) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Location not found',
          });
        }

        const source = sourceLocation[0];

        // Create a new location with copied settings
        const result = await ctx.db
          .insert(kioskLocations)
          .values({
            name: input.name,
            locationId: source.locationId,
            isActive: 1,
            kioskAppearanceDraft: source.kioskAppearanceDraft,
            kioskAppearancePublished: source.kioskAppearancePublished,
            kioskAppearanceVersion: source.kioskAppearanceVersion,
            createdAt: new Date().toISOString().slice(0,19).replace("T"," "),
            updatedAt: new Date().toISOString().slice(0,19).replace("T"," "),
          });

        return {
          id: Number(result[0].insertId),
          name: input.name,
          isActive: 1,
          createdAt: new Date().toISOString().slice(0,19).replace("T"," "),
          updatedAt: new Date().toISOString().slice(0,19).replace("T"," "),
        };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error('Error duplicating location:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to duplicate location',
        });
      }
    }),

  /**
   * Archive a kiosk location (soft delete - sets isActive to 0)
   */
  archiveLocation: platformCatalogProcedure
    .input(z.object({
      locationId: z.number().positive(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (!ctx.db) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database not available',
        });
      }

      try {
        // Check if this is the last active location
        const activeLocations = await ctx.db
          .select()
          .from(kioskLocations)
          .where(eq(kioskLocations.isActive, 1));

        if (activeLocations.length === 1 && activeLocations[0].id === input.locationId) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Cannot archive the last active location',
          });
        }

        const [result] = await ctx.db
          .update(kioskLocations)
          .set({
            isActive: 0,
            updatedAt: new Date().toISOString().slice(0,19).replace("T"," "),
          })
          .where(eq(kioskLocations.id, input.locationId));

        if (result.affectedRows === 0) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Location not found',
          });
        }

        return { success: true, message: 'Location archived' };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error('Error archiving location:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to archive location',
        });
      }
    }),

  /**
   * List all kiosks for a location
   */
  listKiosksByLocation: orgScopedProcedure
    .input(z.object({ locationId: z.number() }))
    .query(async ({ ctx, input }) => {
      if (!ctx.db || !ctx.currentOrganizationId) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database or organization context not available',
        });
      }

      try {
        const result = await ctx.db
          .select()
          .from(kiosks)
          .where(
            and(
              eq(kiosks.organizationId, ctx.currentOrganizationId),
              eq(kiosks.locationId, input.locationId)
            )
          );

        return result.map(k => ({
          id: k.id,
          name: k.name,
          slug: k.slug,
          isActive: k.isActive,
          config: k.config ? JSON.parse(k.config) : null,
          createdAt: k.createdAt,
          updatedAt: k.updatedAt,
        }));
      } catch (error) {
        console.error('Error listing kiosks:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to list kiosks',
        });
      }
    }),

  /**
   * Create a new kiosk
   */
  createKiosk: orgScopedProcedure
    .input(
      z.object({
        locationId: z.number(),
        name: z.string().min(1, 'Kiosk name is required'),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!ctx.db || !ctx.currentOrganizationId) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database or organization context not available',
        });
      }

      try {
        const [site]=await ctx.db.select({id:locations.id}).from(locations).where(and(eq(locations.organizationId,ctx.currentOrganizationId),eq(locations.id,input.locationId))).limit(1);
        if(!site) throw new TRPCError({code:"NOT_FOUND"});
        const slug = input.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') + '-' + crypto.randomUUID();

        const result = await ctx.db
          .insert(kiosks)
          .values({
            organizationId: ctx.currentOrganizationId,
            locationId: input.locationId,
            name: input.name,
            slug: slug,
            isActive: 1,
            config: JSON.stringify(DEFAULT_SETTINGS),
            createdAt: new Date().toISOString().slice(0,19).replace("T"," "),
            updatedAt: new Date().toISOString().slice(0,19).replace("T"," "),
          });

        return {
          id: Number(result[0].insertId),
          name: input.name,
          slug: slug,
          isActive: 1,
          createdAt: new Date().toISOString().slice(0,19).replace("T"," "),
          updatedAt: new Date().toISOString().slice(0,19).replace("T"," "),
        };
      } catch (error) {
        console.error('Error creating kiosk:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to create kiosk',
        });
      }
    }),

  /**
   * Update kiosk name or config
   */
  updateKiosk: orgScopedProcedure
    .input(
      z.object({
        kioskId: z.number(),
        name: z.string().optional(),
        config: z.object({
          background: z.object({
            type: z.enum(['color', 'image', 'preset']).optional(),
            color: z.string().optional(),
            presetKey: z.string().nullable().optional(),
            customUrl: z.string().nullable().optional(),
            blur: z.number().optional(),
            dim: z.number().optional(),
            fit: z.enum(['cover', 'contain', 'stretch']).optional(),
          }).optional(),
          typography: z.object({
            fontFamily: z.string().optional(),
            titleSize: z.number().optional(),
            titleWeight: z.number().optional(),
            subtitleSize: z.number().optional(),
            letterSpacing: z.number().optional(),
            buttonFontSize: z.number().optional(),
          }).optional(),
          layout: z.object({
            spacing: z.enum(['compact', 'comfortable', 'spacious']).optional(),
            alignment: z.enum(['left', 'center', 'right']).optional(),
            maxWidth: z.number().optional(),
          }).optional(),
          content: z.object({
            headline: z.string().optional(),
            subtext: z.string().optional(),
            logoUrl: z.string().nullable().optional(),
            accentColor: z.string().optional(),
          }).optional(),
          behavior: z.object({
            showMemberLogin: z.boolean().optional(),
            showNewStudent: z.boolean().optional(),
            idleSeconds: z.number().optional(),
            autoReturn: z.boolean().optional(),
            screensaverEnabled: z.boolean().optional(),
            screensaverMessage: z.string().optional(),
            screensaverLogoUrl: z.string().nullable().optional(),
          }).optional(),
        }).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const orgId = ctx.currentOrganizationId;
      console.log('[KioskManager] updateKiosk context check:', { hasDb: !!ctx.db, currentOrganizationId: orgId });
      if (!ctx.db || !orgId) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database or organization context not available',
        });
      }

      try {
        console.log('[KioskManager] updateKiosk called with input:', { kioskId: input.kioskId, hasConfig: !!input.config, orgId });
        const updateData: any = { updatedAt: new Date().toISOString().slice(0,19).replace("T"," ") };

        if (input.name) {
          updateData.name = input.name;
          updateData.slug = input.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') + '-' + crypto.randomUUID();
        }

        if (input.config) {
          console.log('[KioskManager] Config received:', JSON.stringify(input.config, null, 2));
          console.log('[KioskManager] Config keys:', Object.keys(input.config));
          console.log('[KioskManager] Config type:', typeof input.config);
          
          // Ensure config is not undefined or null
          if (!input.config || Object.keys(input.config).length === 0) {
            console.error('[KioskManager] Config is empty or invalid');
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: 'Configuration cannot be empty',
            });
          }
          // Store config as JSON string - ensure it's valid
          try {
            updateData.config = JSON.stringify(input.config);
            console.log('[KioskManager] Config stringified successfully');
          } catch (e) {
            console.error('[KioskManager] Failed to stringify config:', e);
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: 'Invalid configuration format',
            });
          }
        }

        console.log('[KioskManager] About to update kiosk:', { kioskId: input.kioskId, orgId });
        const result = await ctx.db
          .update(kiosks)
          .set(updateData)
          .where(
            and(
              eq(kiosks.id, input.kioskId),
              eq(kiosks.organizationId, orgId)
            )
          );
        console.log('[KioskManager] Update result:', result);

        return { success: true, message: 'Kiosk updated' };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error('Error updating kiosk:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to update kiosk',
        });
      }
    }),

  /**
   * Delete a kiosk
   */
  deleteKiosk: orgScopedProcedure
    .input(z.object({ kioskId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (!ctx.db || !ctx.currentOrganizationId) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database or organization context not available',
        });
      }

      try {
        const [result] = await ctx.db
          .delete(kiosks)
          .where(
            and(
              eq(kiosks.id, input.kioskId),
              eq(kiosks.organizationId, ctx.currentOrganizationId)
            )
          );

        if (result.affectedRows === 0) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Kiosk not found',
          });
        }

        return { success: true, message: 'Kiosk deleted' };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error('Error deleting kiosk:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to delete kiosk',
        });
      }
    }),

  /**
   * Duplicate a kiosk with all its settings
   */
  duplicateKiosk: orgScopedProcedure
    .input(
      z.object({
        kioskId: z.number(),
        name: z.string().min(1, 'Kiosk name is required'),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!ctx.db || !ctx.currentOrganizationId) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Database or organization context not available',
        });
      }

      try {
        const source = await ctx.db
          .select()
          .from(kiosks)
          .where(
            and(
              eq(kiosks.id, input.kioskId),
              eq(kiosks.organizationId, ctx.currentOrganizationId)
            )
          )
          .limit(1);

        if (source.length === 0) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Kiosk not found',
          });
        }

        const sourceKiosk = source[0];
        const [site]=await ctx.db.select({id:locations.id}).from(locations).where(and(eq(locations.organizationId,ctx.currentOrganizationId),eq(locations.id,sourceKiosk.locationId))).limit(1);
        if(!site) throw new TRPCError({code:"NOT_FOUND"});
        const slug = input.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') + '-' + crypto.randomUUID();

        const result = await ctx.db
          .insert(kiosks)
          .values({
            organizationId: ctx.currentOrganizationId,
            locationId: sourceKiosk.locationId,
            name: input.name,
            slug: slug,
            isActive: 1,
            config: sourceKiosk.config,
            createdAt: new Date().toISOString().slice(0,19).replace("T"," "),
            updatedAt: new Date().toISOString().slice(0,19).replace("T"," "),
          });

        return {
          id: Number(result[0].insertId),
          name: input.name,
          slug: slug,
          isActive: 1,
          createdAt: new Date().toISOString().slice(0,19).replace("T"," "),
          updatedAt: new Date().toISOString().slice(0,19).replace("T"," "),
        };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error('Error duplicating kiosk:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to duplicate kiosk',
        });
      }
    }),
});
