import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { publicProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { schoolManager, schoolReader } from "./schoolManagement";
import {
  merchandiseItems,
  studentMerchandise,
  students,
  stockAlerts,
  stockUsageHistory,
} from "../drizzle/schema";
import {
  getActiveAlerts,
  getAlertHistory,
  resolveAlert,
} from "./stockAlertEngine";

import {
  getReorderSuggestions,
  updateReorderAnalytics,
  recalculateAllReorderPoints,
  getUsageHistory,
  calculateConsumptionVelocity,
} from "./lib/reorder-analytics";
import { eq, and, sql, gt, inArray, count } from "drizzle-orm";

import crypto from "crypto";

/**
 * Merchandise Router
 * Handles merchandise items, student fulfillment, and confirmation flow
 */
const owned = (org: number) => sql`merchandise_items.organization_id = ${org}`;
const validToken = (token: string) =>
  and(
    eq(studentMerchandise.confirmationToken, token),
    eq(studentMerchandise.fulfillmentStatus, "handed_out"),
    gt(studentMerchandise.confirmationTokenExpiry, sql`CURRENT_TIMESTAMP`)
  );
const tokenInput = z.string().regex(/^[a-f0-9]{64}$/);
const consumed = () =>
  new TRPCError({
    code: "BAD_REQUEST",
    message: "This receipt link is invalid, expired or already used.",
  });
async function checkOwner(org: number, id: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  const [item] = await db
    .select({ id: merchandiseItems.id })
    .from(merchandiseItems)
    .where(and(owned(org), eq(merchandiseItems.id, id)))
    .limit(1);
  if (!item)
    throw new TRPCError({ code: "NOT_FOUND", message: "Item not found." });
}

export const merchandiseRouter = router({
  catalogReady: schoolReader.query(async ({ ctx }) => {
    try {
      await ctx.access.db.execute(
        sql`SELECT organization_id FROM merchandise_items LIMIT 0`
      );
      return true;
    } catch (error) {
      const e = error as { code?: string; cause?: { code?: string } };
      if ((e.cause?.code ?? e.code) === "ER_BAD_FIELD_ERROR") return false;
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Cannot check inventory status.",
      });
    }
  }),
  /**
   * Get all merchandise items
   */
  getItems: schoolReader.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db)
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Database not initialized",
      });

    const items = await db
      .select({
        id: merchandiseItems.id,
        name: merchandiseItems.name,
        type: merchandiseItems.type,
        defaultPrice: merchandiseItems.defaultPrice,
        requiresSize: merchandiseItems.requiresSize,
        sizeOptions: merchandiseItems.sizeOptions,
        description: merchandiseItems.description,
        imageUrl: merchandiseItems.imageUrl,
        stockQuantity: merchandiseItems.stockQuantity,
        lowStockThreshold: merchandiseItems.lowStockThreshold,
        isActive: merchandiseItems.isActive,
        createdAt: merchandiseItems.createdAt,
        updatedAt: merchandiseItems.updatedAt,
      })
      .from(merchandiseItems)
      .where(and(owned(ctx.access.org), eq(merchandiseItems.isActive, 1)));

    return items.map(item => ({
      ...item,
      sizeOptions: item.sizeOptions ? JSON.parse(item.sizeOptions) : null,
    }));
  }),

  /**
   * Create a new merchandise item
   */
  createItem: schoolManager
    .input(
      z.object({
        name: z.string().trim().min(1).max(255),
        type: z.enum(["uniform", "gear", "belt", "equipment", "other"]),
        defaultPrice: z.number().int().min(0),
        requiresSize: z.boolean(),
        sizeOptions: z.array(z.string()).optional(),
        description: z.string().optional(),
        stockQuantity: z.number().int().min(0).optional(),
        lowStockThreshold: z.number().int().min(0).optional(),
        imageUrl: z
          .string()
          .max(500)
          .refine(v => /^https?:\/\//i.test(v) || /^\/(?!\/)/.test(v))
          .optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database not initialized",
        });

      const [item] = await db.execute(sql`
        INSERT INTO merchandise_items (organization_id,name,type,defaultPrice,requiresSize,sizeOptions,description,imageUrl,stockQuantity,lowStockThreshold,isActive)
        VALUES (${ctx.access.org},${input.name},${input.type},${input.defaultPrice},${input.requiresSize ? 1 : 0},
          ${input.sizeOptions ? JSON.stringify(input.sizeOptions) : null},${input.description ?? null},
          ${input.imageUrl ?? null},${input.stockQuantity ?? null},${input.lowStockThreshold ?? null},1)
      `);
      return {
        success: true,
        itemId: Number((item as unknown as { insertId: number }).insertId),
      };
    }),

  /**
   * Attach merchandise item to student
   */
  attachToStudent: schoolReader
    .input(
      z.object({
        studentId: z.number().int(),
        itemId: z.number().int(),
        size: z.string().trim().max(20).optional(),
        pricePaid: z.number().int().min(0).default(0),
        notes: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database not initialized",
        });

      // Verify student exists
      const [student] = await db
        .select()
        .from(students)
        .where(
          and(
            eq(students.organizationId, ctx.access.org),
            eq(students.id, input.studentId)
          )
        )
        .limit(1);
      if (!student) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Student not found",
        });
      }

      // Verify item exists
      const [item] = await db
        .select()
        .from(merchandiseItems)
        .where(
          and(
            owned(ctx.access.org),
            eq(merchandiseItems.isActive, 1),
            eq(merchandiseItems.id, input.itemId)
          )
        )
        .limit(1);
      if (!item) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Merchandise item not found",
        });
      }

      // Check if size is required
      if (item.requiresSize && !input.size) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Size is required for this item",
        });
      }

      const [result] = await db.insert(studentMerchandise).values({
        studentId: input.studentId,
        itemId: input.itemId,
        size: input.size,
        pricePaid: input.pricePaid,
        fulfillmentStatus: "pending",
        notes: input.notes,
      });

      return { success: true, id: result.insertId };
    }),

  /**
   * Get pending fulfillments
   */
  getPendingFulfillments: schoolReader
    .input(
      z.object({
        status: z
          .enum(["pending", "handed_out", "confirmed", "disputed"])
          .optional(),
        programFilter: z.string().optional(),
      })
    )
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database not initialized",
        });

      // Build query
      let query = db
        .select({
          id: studentMerchandise.id,
          studentId: studentMerchandise.studentId,
          studentName: students.firstName,
          studentLastName: students.lastName,
          program: students.program,
          beltRank: students.beltRank,
          itemId: studentMerchandise.itemId,
          itemName: merchandiseItems.name,
          itemType: merchandiseItems.type,
          size: studentMerchandise.size,
          fulfillmentStatus: studentMerchandise.fulfillmentStatus,
          handedOutAt: studentMerchandise.handedOutAt,
          confirmedAt: studentMerchandise.confirmedAt,
          disputeReason: studentMerchandise.disputeReason,
          createdAt: studentMerchandise.createdAt,
        })
        .from(studentMerchandise)
        .leftJoin(students, eq(studentMerchandise.studentId, students.id))
        .leftJoin(
          merchandiseItems,
          eq(studentMerchandise.itemId, merchandiseItems.id)
        );

      // Apply filters
      const conditions = [eq(students.organizationId, ctx.access.org)];
      if (input.status) {
        conditions.push(eq(studentMerchandise.fulfillmentStatus, input.status));
      }
      if (input.programFilter) {
        conditions.push(eq(students.program, input.programFilter));
      }

      if (conditions.length > 0) {
        query = query.where(and(...conditions)) as any;
      }

      const results = await query;

      return results.map(r => ({
        ...r,
        studentFullName: `${r.studentName} ${r.studentLastName}`,
      }));
    }),

  /**
   * Mark item as handed out
   */
  markHandedOut: schoolReader
    .input(
      z.object({
        id: z.number().int(),
        handedOutBy: z.number().int().optional(),
        sendConfirmation: z.boolean().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database not initialized",
        });

      if (input.sendConfirmation)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Use the current pickup queue to generate a private receipt link.",
        });
      const [record] = await db
        .select({ id: studentMerchandise.id, studentId: students.id })
        .from(studentMerchandise)
        .innerJoin(students, eq(studentMerchandise.studentId, students.id))
        .where(
          and(
            eq(students.organizationId, ctx.access.org),
            eq(studentMerchandise.id, input.id)
          )
        )
        .limit(1);
      if (!record)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Assignment not found.",
        });
      const confirmationToken = crypto.randomBytes(32).toString("hex");
      const [result] = await db
        .update(studentMerchandise)
        .set({
          fulfillmentStatus: "handed_out",
          handedOutBy: ctx.user.id,
          handedOutAt: sql`CURRENT_TIMESTAMP`,
          confirmationToken,
          confirmationTokenExpiry: sql`DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 7 DAY)`,
        })
        .where(
          and(
            eq(studentMerchandise.id, record.id),
            eq(studentMerchandise.studentId, record.studentId),
            eq(studentMerchandise.fulfillmentStatus, "pending")
          )
        );
      if (result.affectedRows !== 1)
        throw new TRPCError({
          code: "CONFLICT",
          message: "Assignment already updated. Refresh the queue.",
        });
      return { success: true, confirmationToken };
    }),

  // A receipt link is single-use. The status and expiration checks are atomic.
  confirmReceipt: publicProcedure
    .input(z.object({ token: tokenInput }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [result] = await db
        .update(studentMerchandise)
        .set({
          fulfillmentStatus: "confirmed",
          confirmedAt: sql`CURRENT_TIMESTAMP`,
          confirmationToken: null,
          confirmationTokenExpiry: null,
        })
        .where(validToken(input.token));
      if (result.affectedRows !== 1) throw consumed();
      return { success: true };
    }),
  markDisputed: publicProcedure
    .input(
      z.object({
        token: tokenInput,
        reason: z.string().trim().min(1).max(2000),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [result] = await db
        .update(studentMerchandise)
        .set({
          fulfillmentStatus: "disputed",
          disputeReason: input.reason,
          disputedAt: sql`CURRENT_TIMESTAMP`,
          confirmationToken: null,
          confirmationTokenExpiry: null,
        })
        .where(validToken(input.token));
      if (result.affectedRows !== 1) throw consumed();
      return { success: true };
    }),

  /**
   * Get fulfillment history for a student
   */
  getFulfillmentHistory: schoolReader
    .input(
      z.object({
        studentId: z.number().int(),
      })
    )
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database not initialized",
        });

      const history = await db
        .select({
          id: studentMerchandise.id,
          itemName: merchandiseItems.name,
          itemType: merchandiseItems.type,
          size: studentMerchandise.size,
          pricePaid: studentMerchandise.pricePaid,
          fulfillmentStatus: studentMerchandise.fulfillmentStatus,
          handedOutAt: studentMerchandise.handedOutAt,
          confirmedAt: studentMerchandise.confirmedAt,
          confirmationMethod: studentMerchandise.confirmationMethod,
          disputeReason: studentMerchandise.disputeReason,
          disputedAt: studentMerchandise.disputedAt,
          notes: studentMerchandise.notes,
          createdAt: studentMerchandise.createdAt,
        })
        .from(studentMerchandise)
        .leftJoin(
          merchandiseItems,
          eq(studentMerchandise.itemId, merchandiseItems.id)
        )
        .innerJoin(students, eq(studentMerchandise.studentId, students.id))
        .where(
          and(
            eq(students.organizationId, ctx.access.org),
            eq(studentMerchandise.studentId, input.studentId)
          )
        );

      return history;
    }),

  /**
   * Get fulfillment statistics
   */
  getStatistics: schoolReader.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db)
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Database not initialized",
      });

    const groups = await db
      .select({ status: studentMerchandise.fulfillmentStatus, n: count() })
      .from(studentMerchandise)
      .innerJoin(students, eq(students.id, studentMerchandise.studentId))
      .where(eq(students.organizationId, ctx.access.org))
      .groupBy(studentMerchandise.fulfillmentStatus);
    const n = (key: string) =>
      Number(groups.find(g => g.status === key)?.n ?? 0);
    const stats = {
      pending: n("pending"),
      handedOut: n("handed_out"),
      confirmed: n("confirmed"),
      disputed: n("disputed"),
      total: groups.reduce((t, g) => t + Number(g.n), 0),
      canHandOut: ctx.access.role !== "read_only",
    };
    return stats;
  }),

  /**
   * Get inventory status with low stock alerts
   */
  getInventoryStatus: schoolReader.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db)
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Database not initialized",
      });

    const items = await db
      .select()
      .from(merchandiseItems)
      .where(and(owned(ctx.access.org), eq(merchandiseItems.isActive, 1)));

    return items.map(item => ({
      id: item.id,
      name: item.name,
      type: item.type,
      stockQuantity: item.stockQuantity,
      lowStockThreshold: item.lowStockThreshold,
      isLowStock:
        item.stockQuantity !== null &&
        item.lowStockThreshold !== null &&
        item.stockQuantity <= item.lowStockThreshold,
      isOutOfStock: item.stockQuantity !== null && item.stockQuantity === 0,
      isTracked: item.stockQuantity !== null,
    }));
  }),

  /**
   * Update stock quantity for an item
   */
  updateStock: schoolManager
    .input(
      z.object({
        itemId: z.number().int().positive(),
        newQuantity: z.number().int().min(0).max(2147483647),
        previousQuantity: z.number().int().min(0).optional(),
        adjustmentReason: z
          .enum([
            "received_shipment",
            "inventory_count",
            "correction",
            "damage_loss",
            "other",
          ])
          .optional(),
        notes: z.string().max(4000).optional(),
      })
    )
    .mutation(({ ctx, input }) =>
      ctx.access.db.transaction(async tx => {
        const target = and(
          owned(ctx.access.org),
          eq(merchandiseItems.isActive, 1),
          eq(merchandiseItems.id, input.itemId)
        );
        const [item] = await tx
          .select({ stock: merchandiseItems.stockQuantity })
          .from(merchandiseItems)
          .where(target)
          .for("update");
        if (!item)
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Item not found.",
          });
        const oldQuantity = item.stock ?? 0;
        if (
          input.previousQuantity !== undefined &&
          input.previousQuantity !== oldQuantity
        )
          throw new TRPCError({
            code: "CONFLICT",
            message: "Stock changed. Refresh the list and retry.",
          });
        const difference = input.newQuantity - oldQuantity;
        const reasons = {
          received_shipment: "received_shipment",
          inventory_count: "inventory_count",
          correction: "adjustment",
          damage_loss: "damage",
          other: "other",
        } as const;
        await tx
          .update(merchandiseItems)
          .set({
            stockQuantity: input.newQuantity,
            updatedAt: sql`CURRENT_TIMESTAMP`,
          })
          .where(target);
        await tx.insert(stockUsageHistory).values({
          itemId: input.itemId,
          quantityChange: difference,
          quantityAfter: input.newQuantity,
          changeType: reasons[input.adjustmentReason ?? "other"],
          notes: input.notes,
          changedBy: ctx.user.id,
        });
        return {
          success: true,
          oldQuantity,
          newQuantity: input.newQuantity,
          difference,
        };
      })
    ),

  /**
   * Bulk assign merchandise to students by program and/or belt level
   */
  bulkAssignToStudents: schoolReader
    .input(
      z.object({
        itemId: z.number(),
        program: z.string().optional(),
        beltRank: z.string().optional(),
        sizeMappings: z
          .array(
            z.object({
              studentId: z.number(),
              size: z.string().trim().max(20).optional(),
            })
          )
          .min(1)
          .max(1000),
        pricePaid: z.number().int().min(0).optional(),
        notes: z.string().optional(),
      })
    )
    .mutation(({ ctx, input }) =>
      ctx.access.db.transaction(async tx => {
        const { org } = ctx.access;
        const [item] = await tx
          .select()
          .from(merchandiseItems)
          .where(
            and(
              owned(org),
              eq(merchandiseItems.isActive, 1),
              eq(merchandiseItems.id, input.itemId)
            )
          )
          .for("update");
        if (!item)
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Item not found.",
          });
        const ids = input.sizeMappings.map(m => m.studentId);
        const valid = await tx
          .select({ id: students.id })
          .from(students)
          .where(
            and(
              eq(students.organizationId, org),
              inArray(students.id, ids),
              input.program ? eq(students.program, input.program) : undefined,
              input.beltRank ? eq(students.beltRank, input.beltRank) : undefined
            )
          );
        const existing = await tx
          .select({ id: students.id })
          .from(studentMerchandise)
          .innerJoin(students, eq(students.id, studentMerchandise.studentId))
          .where(
            and(
              eq(students.organizationId, org),
              inArray(students.id, ids),
              eq(studentMerchandise.itemId, item.id)
            )
          );
        const eligible = new Set(valid.map(r => r.id)),
          seen = new Set(existing.map(r => r.id));
        const failedAssignments: Array<{ studentId: number; error: string }> =
          [];
        const rows: Array<typeof studentMerchandise.$inferInsert> = [];
        for (const { studentId, size } of input.sizeMappings) {
          if (!eligible.has(studentId)) {
            failedAssignments.push({
              studentId,
              error: "Student not in the selected group.",
            });
            continue;
          }
          if (seen.has(studentId)) {
            failedAssignments.push({ studentId, error: "Already assigned." });
            continue;
          }
          if (item.requiresSize && !size) {
            failedAssignments.push({ studentId, error: "Size required." });
            continue;
          }
          seen.add(studentId);
          rows.push({
            studentId,
            itemId: item.id,
            pricePaid: input.pricePaid ?? item.defaultPrice,
            size: size || null,
            fulfillmentStatus: "pending",
            notes: input.notes || null,
          });
        }
        if (rows.length) await tx.insert(studentMerchandise).values(rows);
        return {
          success: true,
          successCount: rows.length,
          failedCount: failedAssignments.length,
          successfulAssignments: rows.map(r => r.studentId),
          failedAssignments,
        };
      })
    ),

  /**
   * Get active stock alerts (unresolved)
   */
  getActiveAlerts: schoolReader.query(async ({ ctx }) => {
    return getActiveAlerts(ctx.access.org);
  }),

  /**
   * Get stock alert history (all alerts)
   */
  getAlertHistory: schoolReader
    .input(
      z.object({
        limit: z.number().int().min(1).max(100).optional().default(50),
      })
    )
    .query(async ({ input, ctx }) => {
      return getAlertHistory(ctx.access.org, input.limit);
    }),

  /**
   * Resolve a stock alert
   */
  resolveAlert: schoolManager
    .input(
      z.object({
        alertId: z.number(),
        notes: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const [alert] = await ctx.access.db
        .select({ itemId: stockAlerts.itemId })
        .from(stockAlerts)
        .where(eq(stockAlerts.id, input.alertId))
        .limit(1);
      if (!alert) throw new TRPCError({ code: "NOT_FOUND" });
      await checkOwner(ctx.access.org, alert.itemId);
      return resolveAlert(input.alertId, ctx.user.id, input.notes);
    }),

  // Global notification settings have no school owner. Do not publish them.
  /**
   * Get reorder suggestions (items below reorder point)
   */
  getReorderSuggestions: schoolReader.query(async ({ ctx }) => {
    const suggestions = await getReorderSuggestions(ctx.access.org);
    return suggestions;
  }),

  /**
   * Update reorder analytics for a specific item
   */
  updateReorderAnalytics: schoolManager
    .input(
      z.object({
        itemId: z.number().int(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      await checkOwner(ctx.access.org, input.itemId);
      const result = await updateReorderAnalytics(input.itemId);
      return result;
    }),

  /**
   * Recalculate reorder points for all items
   */
  recalculateAllReorderPoints: schoolManager.mutation(async ({ ctx }) => {
    const results = await recalculateAllReorderPoints(ctx.access.org);
    return { success: true, itemsUpdated: results.length, results };
  }),

  /**
   * Get usage history for an item
   */
  getUsageHistory: schoolReader
    .input(
      z.object({
        itemId: z.number().int(),
        days: z.number().int().min(1).max(365).optional(),
      })
    )
    .query(async ({ input, ctx }) => {
      await checkOwner(ctx.access.org, input.itemId);
      const history = await getUsageHistory(input.itemId, input.days);
      return history;
    }),

  /**
   * Get consumption velocity for an item
   */
  getConsumptionVelocity: schoolReader
    .input(
      z.object({
        itemId: z.number().int(),
        days: z.number().int().optional(),
      })
    )
    .query(async ({ input, ctx }) => {
      await checkOwner(ctx.access.org, input.itemId);
      const velocity30 = await calculateConsumptionVelocity(input.itemId, 30);
      const velocity60 = await calculateConsumptionVelocity(input.itemId, 60);
      const velocity90 = await calculateConsumptionVelocity(input.itemId, 90);
      return {
        velocity30,
        velocity60,
        velocity90,
      };
    }),

  /**
   * Update reorder settings for an item (lead time, safety stock multiplier)
   */
  updateReorderSettings: schoolManager
    .input(
      z.object({
        itemId: z.number().int(),
        leadTimeDays: z.number().int().min(1).max(90).optional(),
        safetyStockMultiplier: z.number().min(1).max(5).optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database not initialized",
        });

      const updateData: any = {};
      if (input.leadTimeDays !== undefined) {
        updateData.leadTimeDays = input.leadTimeDays;
      }
      if (input.safetyStockMultiplier !== undefined) {
        updateData.safetyStockMultiplier =
          input.safetyStockMultiplier.toString();
      }

      await db
        .update(merchandiseItems)
        .set(updateData)
        .where(
          and(
            owned(ctx.access.org),
            eq(merchandiseItems.isActive, 1),
            eq(merchandiseItems.id, input.itemId)
          )
        );

      // Recalculate reorder point with new settings
      await checkOwner(ctx.access.org, input.itemId);
      const result = await updateReorderAnalytics(input.itemId);

      return { success: true, ...result };
    }),
});
