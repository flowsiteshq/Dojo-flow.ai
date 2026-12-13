import { router } from "./_core/trpc";
import { billingOwnerProcedure, platformCatalogProcedure } from "./commerceAccess";
import { z } from "zod";
import { and, asc, eq, desc, inArray } from "drizzle-orm";
import { getDb } from "./db";
import { TRPCError } from "@trpc/server";
import { addOns, discounts, oneTimeFees, organizations, studentTuition, students } from "../drizzle/schema";
import { schoolDate } from "./kaiOverview";
import { assertSchool } from "./commercePolicy";
import { openTuition } from "./tuitionLedger";

// Keep the legacy catalog API aligned with the existing MySQL enum columns.
// A fee type describes its purpose, not a billing interval.
const feePurpose = z.enum(oneTimeFees.feeType.enumValues);
const discountScope = z.enum(discounts.appliesTo.enumValues);
const category = z.enum(addOns.addOnType.enumValues);

export const billingRouter = router({
  // Tuition has no organization column. Use the authenticated tenant in SQL.
  // The organization input partitions client caches and cannot grant access.
  getOpenTuition: billingOwnerProcedure
    .input(z.object({organizationId:z.number().int().positive()}))
    .query(async ({ctx,input}) => {
    const {db,currentOrganizationId} = ctx;
    assertSchool(currentOrganizationId,input.organizationId);
    if (!db) throw new TRPCError({code:"SERVICE_UNAVAILABLE"});
    try {
      const [school] = await db.select({timezone:organizations.timezone})
        .from(organizations).where(eq(organizations.id,currentOrganizationId)).limit(1);
      if (!school?.timezone) throw new Error("Missing school");
      const today = schoolDate(new Date(),school.timezone);
      const invoices = await db.select({
        id:studentTuition.id, studentId:students.id, firstName:students.firstName,
        lastName:students.lastName, amount:studentTuition.amount, dueDate:studentTuition.dueDate,
        status:studentTuition.status
      }).from(studentTuition)
        .innerJoin(students,eq(students.id,studentTuition.studentId))
        .where(and(eq(students.organizationId,currentOrganizationId),
          inArray(studentTuition.status,["pending","overdue"])))
        .orderBy(asc(studentTuition.dueDate),asc(studentTuition.id));
      return openTuition(invoices,today);
    } catch {
      throw new TRPCError({code:"SERVICE_UNAVAILABLE",message:"Tuition records unavailable."});
    }
  }),
  // Get all programs for billing structure
  getPrograms: billingOwnerProcedure
    .query(async ({ctx}) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { programs } = await import("../drizzle/schema");
      const { desc } = await import("drizzle-orm");
      
      const result = await db.select().from(programs).where(eq(programs.organizationId,ctx.currentOrganizationId)).orderBy(desc(programs.createdAt));
      return result;
    }),

  // Get all membership plans
  getMembershipPlans: platformCatalogProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) return [];
      
      const { membershipPlans } = await import("../drizzle/schema");
      const { desc } = await import("drizzle-orm");
      
      const result = await db.select().from(membershipPlans).orderBy(desc(membershipPlans.createdAt));
      return result;
    }),

  // Get all entitlements
  getEntitlements: platformCatalogProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) return [];
      
      const { classEntitlements } = await import("../drizzle/schema");
      const { desc } = await import("drizzle-orm");
      
      const result = await db.select().from(classEntitlements).orderBy(desc(classEntitlements.createdAt));
      return result;
    }),

  // Get all fees
  getFees: platformCatalogProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) return [];
      
      const { desc } = await import("drizzle-orm");
      
      const result = await db.select().from(oneTimeFees).orderBy(desc(oneTimeFees.createdAt));
      return result;
    }),

  // Get all discounts
  getDiscounts: platformCatalogProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) return [];
      
      const { desc } = await import("drizzle-orm");
      
      const result = await db.select().from(discounts).orderBy(desc(discounts.createdAt));
      return result;
    }),

  // Get all add-ons
  getAddOns: platformCatalogProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) return [];
      
      const { desc } = await import("drizzle-orm");
      
      const result = await db.select().from(addOns).orderBy(desc(addOns.createdAt));
      return result;
    }),

  // ========== PROGRAMS CRUD ==========
  
  createProgram: billingOwnerProcedure
    .input(z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      termLength: z.number().optional(),
      eligibility: z.enum(["open", "invitation_only"]).default("open"),
      ageRange: z.string().optional(),
      showOnKiosk: z.number().default(1),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { programs } = await import("../drizzle/schema");
      
      const [program] = await db.insert(programs).values({...input,organizationId:ctx.currentOrganizationId,type:"membership"});
      return program;
    }),

  updateProgram: billingOwnerProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).optional(),
      description: z.string().optional(),
      termLength: z.number().optional(),
      eligibility: z.enum(["open", "invitation_only"]).optional(),
      ageRange: z.string().optional(),
      showOnKiosk: z.number().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { programs } = await import("../drizzle/schema");
      
      const { id, ...updates } = input;
      await db.update(programs)
        .set(updates)
        .where(and(eq(programs.id, id),eq(programs.organizationId,ctx.currentOrganizationId)));
      
      return { success: true };
    }),

  deleteProgram: billingOwnerProcedure
    .input(z.object({
      id: z.number(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { programs } = await import("../drizzle/schema");
      
      await db.delete(programs).where(and(eq(programs.id, input.id),eq(programs.organizationId,ctx.currentOrganizationId)));
      return { success: true };
    }),

  // ========== MEMBERSHIP PLANS CRUD ==========
  
  // Alias for getPlans
  getPlans: platformCatalogProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) return [];
      
      const { membershipPlans } = await import("../drizzle/schema");
      const { desc } = await import("drizzle-orm");
      
      const result = await db.select().from(membershipPlans).orderBy(desc(membershipPlans.createdAt));
      return result;
    }),
  
  createMembershipPlan: platformCatalogProcedure
    .input(z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      
      // Billing frequency
      billingFrequency: z.enum(["monthly", "weekly", "daily", "drop_in"]).optional(),
      
      // Pricing (unified)
      priceAmount: z.number(), // In cents - base price for the frequency
      monthlyPrice: z.number().optional(), // DEPRECATED - for backward compatibility
      
      // Billing interval and anchor
      billingInterval: z.number().default(1).optional(),
      billingAnchorDayOfWeek: z.number().min(0).max(6).optional(), // 0-6 for weekly
      
      // Term length (flexible units)
      termLength: z.number().optional(), // DEPRECATED - months
      termLengthUnits: z.enum(["months", "weeks", "days", "visits"]).optional(),
      termLengthValue: z.number().optional(),
      
      // Drop-in / Visit pack options
      perVisitPrice: z.number().optional(),
      visitPackSize: z.number().optional(),
      visitPackExpiryDays: z.number().optional(),
      chargeOnAttendance: z.number().default(0).optional(),
      
      // Legacy fields
      billingCycle: z.enum(["monthly", "quarterly", "annually"]).default("monthly").optional(),
      registrationFee: z.number().optional(),
      downPayment: z.number().optional(),
      showOnKiosk: z.number().default(1).optional(),
      isPopular: z.number().default(0).optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { membershipPlans } = await import("../drizzle/schema");
      
      // Convert monthlyPrice to priceAmount and monthlyAmount for backward compatibility
      const values: any = {
        name: input.name,
        description: input.description,
        billingFrequency: input.billingFrequency || "monthly",
        priceAmount: input.priceAmount,
        monthlyAmount: input.monthlyPrice || input.priceAmount,
        billingInterval: input.billingInterval,
        billingAnchorDayOfWeek: input.billingAnchorDayOfWeek,
        termLength: input.termLength,
        termLengthUnits: input.termLengthUnits,
        termLengthValue: input.termLengthValue,
        perVisitPrice: input.perVisitPrice,
        visitPackSize: input.visitPackSize,
        visitPackExpiryDays: input.visitPackExpiryDays,
        chargeOnAttendance: input.chargeOnAttendance,
        billingCycle: input.billingCycle,
        registrationFee: input.registrationFee,
        downPayment: input.downPayment,
        showOnKiosk: input.showOnKiosk,
        isPopular: input.isPopular,
      };
      
      const [plan] = await db.insert(membershipPlans).values(values);
      return plan;
    }),

  updateMembershipPlan: platformCatalogProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).optional(),
      description: z.string().optional(),
      
      // Billing frequency
      billingFrequency: z.enum(["monthly", "weekly", "daily", "drop_in"]).optional(),
      
      // Pricing
      priceAmount: z.number().optional(),
      monthlyPrice: z.number().optional(), // DEPRECATED
      
      // Billing interval and anchor
      billingInterval: z.number().optional(),
      billingAnchorDayOfWeek: z.number().min(0).max(6).optional(),
      
      // Term length
      termLength: z.number().optional(),
      termLengthUnits: z.enum(["months", "weeks", "days", "visits"]).optional(),
      termLengthValue: z.number().optional(),
      
      // Drop-in options
      perVisitPrice: z.number().optional(),
      visitPackSize: z.number().optional(),
      visitPackExpiryDays: z.number().optional(),
      chargeOnAttendance: z.number().optional(),
      
      // Legacy fields
      billingCycle: z.enum(["monthly", "quarterly", "annually"]).optional(),
      registrationFee: z.number().optional(),
      downPayment: z.number().optional(),
      showOnKiosk: z.number().optional(),
      isPopular: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { membershipPlans } = await import("../drizzle/schema");
      
      const { id, ...updates } = input;
      
      // Handle backward compatibility
      const values: any = { ...updates };
      if (updates.monthlyPrice !== undefined) {
        values.monthlyAmount = updates.monthlyPrice;
        if (!values.priceAmount) {
          values.priceAmount = updates.monthlyPrice;
        }
      }
      
      await db.update(membershipPlans)
        .set(values)
        .where(eq(membershipPlans.id, id));
      
      return { success: true };
    }),

  deleteMembershipPlan: platformCatalogProcedure
    .input(z.object({
      id: z.number(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { membershipPlans } = await import("../drizzle/schema");
      
      await db.delete(membershipPlans).where(eq(membershipPlans.id, input.id));
      return { success: true };
    }),

  // Bulk delete membership plans
  bulkDeleteMembershipPlans: platformCatalogProcedure
    .input(z.object({
      ids: z.array(z.number()),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { membershipPlans } = await import("../drizzle/schema");
      const { inArray } = await import("drizzle-orm");
      
      // Delete all plans with the given IDs
      await db.delete(membershipPlans).where(inArray(membershipPlans.id, input.ids));
      
      return { 
        success: true, 
        deletedCount: input.ids.length 
      };
    }),

  // Shorter aliases for Plans
  // Alias for createMembershipPlan with multi-frequency support
  createPlan: platformCatalogProcedure
    .input(z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      
      // Billing frequency
      billingFrequency: z.enum(["monthly", "weekly", "daily", "drop_in"]).optional(),
      
      // Pricing (unified)
      priceAmount: z.number(), // In cents - base price for the frequency
      monthlyPrice: z.number().optional(), // DEPRECATED - for backward compatibility
      
      // Billing interval and anchor
      billingInterval: z.number().default(1).optional(),
      billingAnchorDayOfWeek: z.number().min(0).max(6).optional(), // 0-6 for weekly
      
      // Term length (flexible units)
      termLength: z.number().optional(), // DEPRECATED - months
      termLengthUnits: z.enum(["months", "weeks", "days", "visits"]).optional(),
      termLengthValue: z.number().optional(),
      
      // Drop-in / Visit pack options
      perVisitPrice: z.number().optional(),
      visitPackSize: z.number().optional(),
      visitPackExpiryDays: z.number().optional(),
      chargeOnAttendance: z.number().default(0).optional(),
      
      // Legacy fields
      billingCycle: z.enum(["monthly", "quarterly", "annually"]).default("monthly").optional(),
      registrationFee: z.number().optional(),
      downPayment: z.number().optional(),
      showOnKiosk: z.number().default(1).optional(),
      isPopular: z.number().default(0).optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { membershipPlans } = await import("../drizzle/schema");
      
      // Build values object, filtering out undefined to prevent Drizzle from omitting fields
      const rawValues: any = {
        name: input.name,
        description: input.description,
        billingFrequency: input.billingFrequency || "monthly",
        priceAmount: input.priceAmount,
        monthlyAmount: input.monthlyPrice || input.priceAmount,
        billingInterval: input.billingInterval,
        billingAnchorDayOfWeek: input.billingAnchorDayOfWeek,
        termLength: input.termLength,
        termLengthUnits: input.termLengthUnits,
        termLengthValue: input.termLengthValue,
        perVisitPrice: input.perVisitPrice,
        visitPackSize: input.visitPackSize,
        visitPackExpiryDays: input.visitPackExpiryDays,
        chargeOnAttendance: input.chargeOnAttendance,
        billingCycle: input.billingCycle,
        registrationFee: input.registrationFee,
        downPayment: input.downPayment,
        showOnKiosk: input.showOnKiosk,
        isPopular: input.isPopular,
      };
      
      // Filter out undefined values
      const values = Object.fromEntries(
        Object.entries(rawValues).filter(([_, v]) => v !== undefined)
      );
      
      // Use raw SQL to bypass Drizzle ORM issue with ENUM fields
      const { sql } = await import("drizzle-orm");
      
      const result: any = await db.execute(
        sql`INSERT INTO membership_plans SET 
          name = ${values.name},
          description = ${values.description},
          billingFrequency = ${values.billingFrequency},
          priceAmount = ${values.priceAmount},
          monthlyAmount = ${values.monthlyAmount},
          ${values.billingInterval !== undefined ? sql`billingInterval = ${values.billingInterval},` : sql``}
          ${values.billingAnchorDayOfWeek !== undefined ? sql`billingAnchorDayOfWeek = ${values.billingAnchorDayOfWeek},` : sql``}
          ${values.termLength !== undefined ? sql`termLength = ${values.termLength},` : sql``}
          ${values.termLengthUnits !== undefined ? sql`termLengthUnits = ${values.termLengthUnits},` : sql``}
          ${values.termLengthValue !== undefined ? sql`termLengthValue = ${values.termLengthValue},` : sql``}
          ${values.perVisitPrice !== undefined ? sql`perVisitPrice = ${values.perVisitPrice},` : sql``}
          ${values.visitPackSize !== undefined ? sql`visitPackSize = ${values.visitPackSize},` : sql``}
          ${values.visitPackExpiryDays !== undefined ? sql`visitPackExpiryDays = ${values.visitPackExpiryDays},` : sql``}
          ${values.chargeOnAttendance !== undefined ? sql`chargeOnAttendance = ${values.chargeOnAttendance},` : sql``}
          ${values.billingCycle !== undefined ? sql`billingCycle = ${values.billingCycle},` : sql``}
          ${values.registrationFee !== undefined ? sql`registrationFee = ${values.registrationFee},` : sql``}
          ${values.downPayment !== undefined ? sql`downPayment = ${values.downPayment},` : sql``}
          isPopular = ${values.isPopular || 0}
        `
      );
      
      // Fetch the inserted plan
      const { eq } = await import("drizzle-orm");
      const [plan] = await db.select().from(membershipPlans).where(eq(membershipPlans.id, Number(result[0].insertId)));
      
      return plan;
    }),

  // Alias for updateMembershipPlan with multi-frequency support
  updatePlan: platformCatalogProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).optional(),
      description: z.string().optional(),
      
      // Billing frequency
      billingFrequency: z.enum(["monthly", "weekly", "daily", "drop_in"]).optional(),
      
      // Pricing
      priceAmount: z.number().optional(),
      monthlyPrice: z.number().optional(), // DEPRECATED
      
      // Billing interval and anchor
      billingInterval: z.number().optional(),
      billingAnchorDayOfWeek: z.number().min(0).max(6).optional(),
      
      // Term length
      termLength: z.number().optional(),
      termLengthUnits: z.enum(["months", "weeks", "days", "visits"]).optional(),
      termLengthValue: z.number().optional(),
      
      // Drop-in options
      perVisitPrice: z.number().optional(),
      visitPackSize: z.number().optional(),
      visitPackExpiryDays: z.number().optional(),
      chargeOnAttendance: z.number().optional(),
      
      // Legacy fields
      billingCycle: z.enum(["monthly", "quarterly", "annually"]).optional(),
      registrationFee: z.number().optional(),
      downPayment: z.number().optional(),
      showOnKiosk: z.number().optional(),
      isPopular: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { membershipPlans } = await import("../drizzle/schema");
      
      const { id, ...updates } = input;
      
      // Handle backward compatibility
      const values: any = { ...updates };
      if (updates.monthlyPrice !== undefined) {
        values.monthlyAmount = updates.monthlyPrice;
        if (!values.priceAmount) {
          values.priceAmount = updates.monthlyPrice;
        }
      }
      
      await db.update(membershipPlans)
        .set(values)
        .where(eq(membershipPlans.id, id));
      
      return { success: true };
    }),

  deletePlan: platformCatalogProcedure
    .input(z.object({
      id: z.number(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { membershipPlans } = await import("../drizzle/schema");
      
      await db.delete(membershipPlans).where(eq(membershipPlans.id, input.id));
      return { success: true };
    }),

  // Bulk delete plans (alias)
  bulkDeletePlans: platformCatalogProcedure
    .input(z.object({
      ids: z.array(z.number()),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { membershipPlans } = await import("../drizzle/schema");
      const { inArray } = await import("drizzle-orm");
      
      // Delete all plans with the given IDs
      await db.delete(membershipPlans).where(inArray(membershipPlans.id, input.ids));
      
      return { 
        success: true, 
        deletedCount: input.ids.length 
      };
    }),

  // ========== ENTITLEMENTS CRUD ==========
  
  createEntitlement: platformCatalogProcedure
    .input(z.object({
      name: z.string().min(1),
      classesPerWeek: z.number().optional(),
      classesPerMonth: z.number().optional(),
      isUnlimited: z.number().default(0),
      classDuration: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { classEntitlements } = await import("../drizzle/schema");
      
      const [entitlement] = await db.insert(classEntitlements).values(input);
      return entitlement;
    }),

  updateEntitlement: platformCatalogProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).optional(),
      classesPerWeek: z.number().optional(),
      classesPerMonth: z.number().optional(),
      isUnlimited: z.number().optional(),
      classDuration: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { classEntitlements } = await import("../drizzle/schema");
      
      const { id, ...updates } = input;
      await db.update(classEntitlements)
        .set(updates)
        .where(eq(classEntitlements.id, id));
      
      return { success: true };
    }),

  deleteEntitlement: platformCatalogProcedure
    .input(z.object({
      id: z.number(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const { classEntitlements } = await import("../drizzle/schema");
      
      await db.delete(classEntitlements).where(eq(classEntitlements.id, input.id));
      return { success: true };
    }),

  // ========== FEES CRUD ==========
  
  createFee: platformCatalogProcedure
    .input(z.object({
      name: z.string().min(1),
      amount: z.number(),
      feeType: feePurpose.default("other"),
      chargeWhen: z.enum(["signup", "testing_event", "certification_event", "manual"]).default("signup"),
      isRequired: z.number().default(1),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      
      const [fee] = await db.insert(oneTimeFees).values(input);
      return fee;
    }),

  updateFee: platformCatalogProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).optional(),
      amount: z.number().optional(),
      feeType: feePurpose.optional(),
      chargeWhen: z.enum(["signup", "testing_event", "certification_event", "manual"]).optional(),
      isRequired: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      
      const { id, ...updates } = input;
      await db.update(oneTimeFees)
        .set(updates)
        .where(eq(oneTimeFees.id, id));
      
      return { success: true };
    }),

  deleteFee: platformCatalogProcedure
    .input(z.object({
      id: z.number(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      
      await db.delete(oneTimeFees).where(eq(oneTimeFees.id, input.id));
      return { success: true };
    }),

  // ========== DISCOUNTS CRUD ==========
  
  createDiscount: platformCatalogProcedure
    .input(z.object({
      name: z.string().min(1),
      discountType: z.enum(["percentage", "fixed_amount", "waive_fee"]).default("fixed_amount"),
      discountValue: z.number(),
      appliesTo: discountScope,
      eligibilityRules: z.string().optional(),
      requiresApproval: z.number().default(0),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      
      const [discount] = await db.insert(discounts).values(input);
      return discount;
    }),

  updateDiscount: platformCatalogProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).optional(),
      discountType: z.enum(["percentage", "fixed_amount", "waive_fee"]).optional(),
      discountValue: z.number().optional(),
      appliesTo: discountScope.optional(),
      eligibilityRules: z.string().optional(),
      requiresApproval: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      
      const { id, ...updates } = input;
      await db.update(discounts)
        .set(updates)
        .where(eq(discounts.id, id));
      
      return { success: true };
    }),

  deleteDiscount: platformCatalogProcedure
    .input(z.object({
      id: z.number(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      
      await db.delete(discounts).where(eq(discounts.id, input.id));
      return { success: true };
    }),

  // ========== ADD-ONS CRUD ==========
  
  createAddOn: platformCatalogProcedure
    .input(z.object({
      name: z.string().min(1),
      price: z.number(),
      category: category.default("workshop"),
      capacity: z.number().optional(),
      currentEnrollment: z.number().default(0),
      description: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      
      const {category: addOnType, capacity: maxCapacity, ...fields} = input;
      const [addOn] = await db.insert(addOns).values({...fields, addOnType, maxCapacity});
      return addOn;
    }),

  updateAddOn: platformCatalogProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).optional(),
      price: z.number().optional(),
      category: category.optional(),
      capacity: z.number().optional(),
      currentEnrollment: z.number().optional(),
      description: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      
      const {id, category: addOnType, capacity: maxCapacity, ...updates} = input;
      await db.update(addOns)
        .set({...updates, addOnType, maxCapacity})
        .where(eq(addOns.id, id));
      
      return { success: true };
    }),

  deleteAddOn: platformCatalogProcedure
    .input(z.object({
      id: z.number(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      
      await db.delete(addOns).where(eq(addOns.id, input.id));
      return { success: true };
    }),

  // ========== EXISTING BILLING METHODS ==========

  // Create PC Bancard application
});
