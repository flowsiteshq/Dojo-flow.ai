import { z } from "zod";
import { publicProcedure, orgScopedProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import {
  getAllPlans,
  getPlanById,
  getOrganizationSubscription,
  getCreditBalance,
  getCreditTransactions,
} from "./subscriptionDb";
import { billingOwnerProcedure } from "./commerceAccess";
import {
  assertSchool,
  completedSubscription,
  billingOrigin,
} from "./commercePolicy";
import {
  createSubscriptionCheckout,
  createTrialCheckout,
} from "./stripeSubscription";
import { stripe } from "./stripe";

const packagePrices: Record<number, number> = {
  1000: 4900,
  3000: 9900,
  7500: 19900,
  20000: 44900,
};

export const subscriptionRouter = router({
  /**
   * Get all available subscription plans
   */
  getPlans: publicProcedure.query(async () => {
    return getAllPlans();
  }),

  /**
   * Get a specific plan by ID
   */
  getPlan: publicProcedure
    .input(z.object({ planId: z.number() }))
    .query(async ({ input }) => {
      const plan = await getPlanById(input.planId);
      if (!plan) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Plan not found" });
      }
      return plan;
    }),

  /**
   * Get organization's current subscription (requires auth)
   */
  getCurrentSubscription: billingOwnerProcedure
    .input(z.object({ organizationId: z.number() }))
    .query(async ({ input, ctx }) => {
      assertSchool(ctx.currentOrganizationId, input.organizationId);
      const subscription = await getOrganizationSubscription(
        input.organizationId
      );
      if (!subscription) {
        return null;
      }

      // Also fetch the plan details
      const plan = await getPlanById(subscription.planId);

      return {
        ...subscription,
        plan,
      };
    }),

  getCreditBalance: orgScopedProcedure
    .input(z.object({ organizationId: z.number() }))
    .query(async ({ input, ctx }) => {
      assertSchool(ctx.currentOrganizationId, input.organizationId);
      const balance = await getCreditBalance(input.organizationId);
      if (!balance) {
        return null;
      }
      return balance;
    }),

  /**
   * Get credit transactions with optional filters
   */
  getCreditTransactions: billingOwnerProcedure
    .input(
      z.object({
        organizationId: z.number(),
        limit: z.number().int().min(1).max(500).optional(),
        offset: z.number().int().nonnegative().optional(),
        startDate: z.date().optional(),
        endDate: z.date().optional(),
        taskType: z
          .enum([
            "kai_chat",
            "ai_sms",
            "ai_email",
            "ai_phone_call",
            "automation",
            "data_analysis",
            "other",
          ])
          .optional(),
      })
    )
    .query(async ({ input, ctx }) => {
      assertSchool(ctx.currentOrganizationId, input.organizationId);
      return getCreditTransactions(input.organizationId, {
        limit: input.limit,
        offset: input.offset,
        startDate: input.startDate,
        endDate: input.endDate,
        taskType: input.taskType,
      });
    }),

  checkCredits: orgScopedProcedure
    .input(
      z.object({
        organizationId: z.number(),
        amount: z.number(),
      })
    )
    .query(async ({ input, ctx }) => {
      assertSchool(ctx.currentOrganizationId, input.organizationId);
      const balance = await getCreditBalance(input.organizationId);

      if (!balance) {
        return { hasCredits: false, balance: 0 };
      }

      return {
        hasCredits: balance.balance >= input.amount,
        balance: balance.balance,
      };
    }),

  /**
   * Get credit usage summary
   */
  getCreditUsageSummary: orgScopedProcedure
    .input(
      z.object({
        organizationId: z.number(),
        startDate: z.date().optional(),
        endDate: z.date().optional(),
      })
    )
    .query(async ({ input, ctx }) => {
      assertSchool(ctx.currentOrganizationId, input.organizationId);
      const transactions = await getCreditTransactions(input.organizationId, {
        startDate: input.startDate,
        endDate: input.endDate,
      });

      const summary = {
        totalDeductions: 0,
        totalAdditions: 0,
        byTaskType: {} as Record<string, number>,
        transactionCount: transactions.length,
      };

      transactions.forEach(tx => {
        if (tx.type === "deduction") {
          summary.totalDeductions += Math.abs(tx.amount);
          if (tx.taskType) {
            summary.byTaskType[tx.taskType] =
              (summary.byTaskType[tx.taskType] || 0) + Math.abs(tx.amount);
          }
        } else {
          summary.totalAdditions += tx.amount;
        }
      });

      return summary;
    }),

  /**
   * Create Stripe checkout session for 7-day trial
   */
  createTrialCheckout: billingOwnerProcedure
    .input(
      z.object({
        organizationId: z.number(),
        customerEmail: z.string().email().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      assertSchool(ctx.currentOrganizationId, input.organizationId);
      const baseUrl = billingOrigin();

      const result = await createTrialCheckout({
        organizationId: input.organizationId,
        successUrl:
          baseUrl +
          "/billing/success?session_id={CHECKOUT_SESSION_ID}&trial=true",
        cancelUrl: baseUrl + "/pricing",
        customerEmail: ctx.user.email || undefined,
      });

      return result;
    }),

  /**
   * Create Stripe checkout session for subscription
   */
  createCheckoutSession: billingOwnerProcedure
    .input(
      z.object({
        organizationId: z.number(),
        planId: z.number(),
        customerEmail: z.string().email().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      assertSchool(ctx.currentOrganizationId, input.organizationId);
      const baseUrl = billingOrigin();

      const result = await createSubscriptionCheckout({
        organizationId: input.organizationId,
        planId: input.planId,
        successUrl: `${baseUrl}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${baseUrl}/pricing`,
        customerEmail: ctx.user.email || undefined,
      });

      return result;
    }),

  /**
   * Create Stripe checkout session for credit top-up
   */
  createCreditTopUpCheckout: billingOwnerProcedure
    .input(
      z.object({
        organizationId: z.number(),
        credits: z.number().int().min(100).max(25000),
        customerEmail: z.string().email().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      assertSchool(ctx.currentOrganizationId, input.organizationId);
      const { createCreditTopUpCheckout } = await import(
        "./stripeSubscription"
      );
      const baseUrl = billingOrigin();

      // Package-based pricing (matches AddCreditsModal packages)
      // Fall back to $0.049/credit for custom amounts
      const amountInCents =
        packagePrices[input.credits] ?? Math.round(input.credits * 4.9);

      const result = await createCreditTopUpCheckout({
        organizationId: input.organizationId,
        credits: input.credits,
        amountInCents,
        successUrl: `${baseUrl}/billing/credits`,
        cancelUrl: `${baseUrl}/billing/credits`,
        customerEmail: ctx.user.email || undefined,
        userId: ctx.user?.id,
      });

      return result;
    }),

  /**
   * Get credit top-up pricing tiers
   */
  getCreditTopUpPricing: publicProcedure.query(() => {
    return {
      tiers: Object.entries(packagePrices).map(([count, price]) => ({
        credits: Number(count),
        price,
      })),
      customPricing: {
        minCredits: 100,
        maxCredits: 25000,
        pricePerCredit: 4.9,
      },
    };
  }),

  /**
   * Get billing snapshot - returns all plan and billing data needed for the modal
   */
  getBillingSnapshot: billingOwnerProcedure
    .input(
      z.object({
        organizationId: z.number(),
      })
    )
    .query(async ({ input, ctx }) => {
      assertSchool(ctx.currentOrganizationId, input.organizationId);
      try {
        // Get subscription and plan
        const subscription = await getOrganizationSubscription(
          input.organizationId
        );
        const plan = subscription
          ? await getPlanById(subscription.planId)
          : null;

        // Get credit balance
        const creditBalance = await getCreditBalance(input.organizationId);

        return {
          planName: plan?.name || "No subscription",
          status: subscription?.status || "inactive",
          renewalDate: subscription?.currentPeriodEnd || null,
          monthlyCreditsIncluded: plan?.monthlyCredits || 0,
          currentCreditBalance: creditBalance?.balance || 0,
          orgId: input.organizationId,
          stripeCustomerId: subscription?.stripeCustomerId || null,
          stripeSubscriptionId: subscription?.stripeSubscriptionId || null,
          billingCycle: subscription?.billingCycle || "monthly",
          totalPurchased: creditBalance?.totalPurchased || 0,
          totalUsed: creditBalance?.totalUsed || 0,
        };
      } catch (error) {
        console.error("[getBillingSnapshot] Error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to fetch billing snapshot",
        });
      }
    }),

  /**
   * Get default payment method from Stripe
   */
  getDefaultPaymentMethod: billingOwnerProcedure
    .input(
      z.object({
        organizationId: z.number(),
      })
    )
    .query(async ({ input, ctx }) => {
      assertSchool(ctx.currentOrganizationId, input.organizationId);
      try {
        if (!stripe) {
          return null;
        }

        const subscription = await getOrganizationSubscription(
          input.organizationId
        );
        if (!subscription?.stripeCustomerId) {
          return null;
        }

        // Get customer from Stripe
        const customer = (await stripe.customers.retrieve(
          subscription.stripeCustomerId
        )) as any;

        if (!customer.invoice_settings?.default_payment_method) {
          return null;
        }

        // Get the payment method details
        const paymentMethod = (await stripe.paymentMethods.retrieve(
          customer.invoice_settings.default_payment_method as string
        )) as any;

        if (paymentMethod.type === "card" && paymentMethod.card) {
          return {
            brand: paymentMethod.card.brand,
            last4: paymentMethod.card.last4,
            expMonth: paymentMethod.card.exp_month,
            expYear: paymentMethod.card.exp_year,
          };
        }

        return null;
      } catch (error) {
        console.error("[getDefaultPaymentMethod] Error:", error);
        return null; // Gracefully return null on error
      }
    }),

  createBillingPortalSession: billingOwnerProcedure
    .input(
      z.object({
        organizationId: z.number().int().positive(),
        returnUrl: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      assertSchool(ctx.currentOrganizationId, input.organizationId);
      const subscription = await getOrganizationSubscription(
        ctx.currentOrganizationId
      );
      if (!stripe || !subscription?.stripeCustomerId)
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "No linked Stripe customer is available.",
        });
      const portal = await stripe.billingPortal.sessions.create({
        customer: subscription.stripeCustomerId,
        return_url: billingOrigin() + "/subscription?billing=return",
      });
      return { url: portal.url };
    }),

  // Read-only confirmation. Only the signed webhook may allocate credits.
  verifyCheckoutSession: billingOwnerProcedure
    .input(
      z.object({
        sessionId: z.string().startsWith("cs_").max(255),
        organizationId: z.number().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const orgId = ctx.currentOrganizationId;
      if (input.organizationId !== undefined)
        assertSchool(orgId, input.organizationId);
      if (!stripe)
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Checkout is unavailable.",
        });
      const session = await stripe.checkout.sessions.retrieve(input.sessionId);
      if (!completedSubscription(session, orgId))
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Checkout could not be confirmed for this school.",
        });
      const saved = await getOrganizationSubscription(orgId);
      const activated =
        !!saved &&
        saved.stripeCustomerId === session.customer &&
        saved.stripeSubscriptionId === session.subscription &&
        ["active", "trial"].includes(saved.status);
      return {
        success: activated,
        trial: activated && saved?.status === "trial",
      };
    }),
});
