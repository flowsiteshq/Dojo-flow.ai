/**
 * Stripe Subscription Service
 *
 * Handles subscription checkout, webhooks, and lifecycle management
 */

import Stripe from "stripe";
import { completedSubscription } from "./commercePolicy";
import { organizations } from "../drizzle/schema";
import { getDb } from "./db";
import {
  organizationSubscriptions,
  aiCreditBalance,
  subscriptionPlans,
  creditTopUps,
  aiCreditTransactions,
} from "../drizzle/schema";
import { eq, and } from "drizzle-orm";

// Use STRIPE_SECRET_KEY (set to DojoFlow live key in Railway)
let _stripeInstance: Stripe | null = null;
function getStripeInstance(): Stripe {
  if (!_stripeInstance) {
    const key = process.env.STRIPE_SECRET_KEY || "";
    if (!key) {
      throw new Error("STRIPE_SECRET_KEY is not configured");
    }
    _stripeInstance = new Stripe(key, {
      apiVersion: "2025-11-17.clover" as any,
    });
  }
  return _stripeInstance;
}
const stripe = new Proxy({} as Stripe, {
  get(_target, prop) {
    return (getStripeInstance() as any)[prop];
  },
});

/**
 * Create Stripe checkout session for subscription
 */
export async function createSubscriptionCheckout(params: {
  organizationId: number;
  planId: number;
  successUrl: string;
  cancelUrl: string;
  customerEmail?: string;
}) {
  const { organizationId, planId, successUrl, cancelUrl, customerEmail } =
    params;

  // Get plan details
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const planResults = await db
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.id, planId))
    .limit(1);

  const plan = planResults[0];

  if (!plan || plan.isActive !== 1 || plan.monthlyPrice <= 0) {
    throw new Error("Subscription plan not found");
  }

  // Check if organization already has a Stripe customer ID
  const existingSub = await db
    .select()
    .from(organizationSubscriptions)
    .where(eq(organizationSubscriptions.organizationId, organizationId))
    .limit(1);

  const existingSubRecord = existingSub[0];

  if (
    existingSubRecord?.stripeSubscriptionId &&
    existingSubRecord.status !== "cancelled"
  )
    throw new Error(
      "Manage your existing subscription through the billing portal."
    );
  const sessionParams: Stripe.Checkout.SessionCreateParams = {
    mode: "subscription",
    payment_method_types: ["card"],
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: {
            name: plan.name,
            description: plan.name || undefined,
          },
          recurring: {
            interval: "month",
          },
          unit_amount: plan.monthlyPrice, // Already in cents
        },
        quantity: 1,
      },
    ],
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata: {
      organizationId: organizationId.toString(),
      planId: planId.toString(),
    },
  };

  // Add customer email if provided
  if (customerEmail && !existingSubRecord?.stripeCustomerId) {
    sessionParams.customer_email = customerEmail;
  }

  // Use existing customer if available
  if (existingSubRecord?.stripeCustomerId) {
    sessionParams.customer = existingSubRecord.stripeCustomerId;
  }

  const session = await stripe.checkout.sessions.create(sessionParams);

  return {
    sessionId: session.id,
    url: session.url,
  };
}

/**
 * Handle successful subscription checkout
 */
export async function handleCheckoutComplete(session: Stripe.Checkout.Session) {
  const { organizationId, planId, trialType } = session.metadata as {
    organizationId: string;
    planId?: string;
    trialType?: string;
  };

  if (!organizationId) {
    throw new Error("Missing organizationId in checkout session metadata");
  }

  const orgId = Number(organizationId);
  if (
    !completedSubscription(session, orgId) ||
    (!planId && trialType !== "trial_7day")
  )
    throw new Error("Subscription checkout not confirmed");
  const subscriptionId = session.subscription as string;
  const customerId = session.customer as string;

  const connection = await getDb();
  if (!connection) throw new Error("Database not available");
  const current = await stripe.subscriptions.retrieve(subscriptionId);
  if (
    current.customer !== customerId ||
    !["trialing", "active"].includes(current.status)
  )
    return { success: false };
  const period = current.items.data[0];
  if (!period?.current_period_start || !period.current_period_end)
    throw new Error("Subscription period missing");
  return connection.transaction(async db => {
    const [owner] = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .for("update");
    if (!owner) throw new Error("School not found");

    // Determine if this is a trial checkout
    const isTrial = trialType === "trial_7day" && current.status === "trialing";

    let planIdToUse = planId ? parseInt(planId) : 1; // Default to plan 1 if not provided
    let creditsToAllocate = 15; // 15 starter credits for 7-day trial

    // If not a trial, get plan details for credit allocation
    if (!isTrial && planId) {
      const pId = parseInt(planId);
      const planResults = await db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, pId))
        .limit(1);

      const plan = planResults[0];

      if (!plan) {
        throw new Error("Plan not found");
      }

      planIdToUse = pId;
      creditsToAllocate = plan.monthlyCredits;
    }

    // Check if subscription already exists
    const existingResults = await db
      .select()
      .from(organizationSubscriptions)
      .where(eq(organizationSubscriptions.organizationId, orgId))
      .limit(1);

    const existing = existingResults[0];

    if (existing?.stripeSubscriptionId === subscriptionId)
      return { success: true };
    if (existing?.stripeCustomerId && existing.stripeCustomerId !== customerId)
      throw new Error("Customer mismatch");
    if (existing?.stripeSubscriptionId && existing.status !== "cancelled")
      throw new Error("Subscription conflict");
    const trialEndDate = new Date(period.current_period_end * 1000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");
    const startDate = new Date(period.current_period_start * 1000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");
    if (existing) {
      // Update existing subscription
      await db
        .update(organizationSubscriptions)
        .set({
          planId: planIdToUse,
          status: isTrial ? "trial" : "active",
          stripeSubscriptionId: subscriptionId,
          stripeCustomerId: customerId,
          currentPeriodStart: startDate,
          currentPeriodEnd: trialEndDate,
          trialEndsAt: isTrial ? trialEndDate : null,
          updatedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
        })
        .where(eq(organizationSubscriptions.organizationId, orgId));
    } else {
      // Create new subscription
      await db.insert(organizationSubscriptions).values({
        organizationId: orgId,
        planId: planIdToUse,
        status: isTrial ? "trial" : "active",
        stripeSubscriptionId: subscriptionId,
        stripeCustomerId: customerId,
        currentPeriodStart: startDate,
        currentPeriodEnd: trialEndDate,
        trialEndsAt: isTrial ? trialEndDate : null,
        createdAt: new Date().toISOString().slice(0, 19).replace("T", " "),
        updatedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
      });
    }

    // Allocate credits (100 for trial, plan credits for regular)
    await allocateMonthlyCredits(db, orgId, creditsToAllocate);

    console.log(
      `[Stripe Webhook] Checkout completed for org ${orgId}. Trial: ${isTrial}, Credits: ${creditsToAllocate}`
    );

    return { success: true };
  });
}

/**
 * Allocate monthly credits to organization
 */
type Tx = Parameters<
  Parameters<NonNullable<Awaited<ReturnType<typeof getDb>>>["transaction"]>[0]
>[0];
async function allocateMonthlyCredits(
  db: Tx,
  organizationId: number,
  credits: number
) {
  const existingResults = await db
    .select()
    .from(aiCreditBalance)
    .where(eq(aiCreditBalance.organizationId, organizationId))
    .limit(1)
    .for("update");

  const existing = existingResults[0];

  if (existing) {
    // Add credits to existing balance
    await db
      .update(aiCreditBalance)
      .set({
        balance: existing.balance + credits,
        periodAllowance: credits,
        periodUsed: 0,
        updatedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
      })
      .where(eq(aiCreditBalance.organizationId, organizationId));
  } else {
    // Create new credit balance
    await db.insert(aiCreditBalance).values({
      organizationId,
      balance: credits,
      periodAllowance: credits,
      periodUsed: 0,
      createdAt: new Date().toISOString().slice(0, 19).replace("T", " "),
      updatedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
    });
  }
  await db
    .insert(aiCreditTransactions)
    .values({
      organizationId,
      type: "allocation",
      amount: credits,
      balanceAfter: (existing?.balance ?? 0) + credits,
      description: "Subscription credits",
    });
}

/**
 * Handle subscription renewal
 */
export async function handleSubscriptionRenewed(
  subscription: Stripe.Subscription
) {
  const customerId = subscription.customer as string;

  if (subscription.status !== "active") return { success: false };
  const connection = await getDb();
  if (!connection) throw new Error("Database not available");
  return connection.transaction(async db => {
    const [sub] = await db
      .select()
      .from(organizationSubscriptions)
      .where(
        and(
          eq(organizationSubscriptions.stripeCustomerId, customerId),
          eq(organizationSubscriptions.stripeSubscriptionId, subscription.id)
        )
      )
      .limit(1)
      .for("update");
    if (!sub) throw new Error("Organization subscription not found");
    const period = subscription.items.data[0];
    if (!period?.current_period_start || !period.current_period_end)
      throw new Error("Subscription period missing");
    const start = new Date(period.current_period_start * 1000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");
    if (
      sub.currentPeriodStart &&
      sub.currentPeriodStart.replace("T", " ").slice(0, 19) >=
        start.slice(0, 19)
    )
      return { success: true };
    const [plan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, sub.planId))
      .limit(1);
    if (!plan) throw new Error("Plan not found");
    await db
      .update(organizationSubscriptions)
      .set({
        currentPeriodStart: start,
        currentPeriodEnd: new Date(period.current_period_end * 1000)
          .toISOString()
          .slice(0, 19)
          .replace("T", " "),
        status: "active",
        trialEndsAt: null,
      })
      .where(eq(organizationSubscriptions.id, sub.id));
    await allocateMonthlyCredits(db, sub.organizationId, plan.monthlyCredits);
    return { success: true };
  });
}

/**
 * Handle subscription cancellation
 */
export async function handleSubscriptionCanceled(
  subscription: Stripe.Subscription
) {
  const customerId = subscription.customer as string;

  // Find organization by Stripe customer ID
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const orgSubResults = await db
    .select()
    .from(organizationSubscriptions)
    .where(
      and(
        eq(organizationSubscriptions.stripeCustomerId, customerId),
        eq(organizationSubscriptions.stripeSubscriptionId, subscription.id)
      )
    )
    .limit(1);

  const orgSub = orgSubResults[0];

  if (!orgSub) {
    throw new Error("Organization subscription not found");
  }

  // Update subscription status
  await db
    .update(organizationSubscriptions)
    .set({
      status: "cancelled",
      cancelledAt: new Date().toISOString().slice(0, 19).replace("T", " "),
      updatedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
    })
    .where(eq(organizationSubscriptions.id, orgSub.id));

  return { success: true };
}

/**
 * Handle payment failure
 */
export async function handlePaymentFailed(invoice: Stripe.Invoice) {
  const customerId = invoice.customer as string;
  const subscription =
    invoice.parent?.subscription_details?.subscription ||
    (invoice as Stripe.Invoice & { subscription?: string }).subscription;
  if (typeof subscription !== "string") return { success: false };

  // Find organization by Stripe customer ID
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const orgSubResults = await db
    .select()
    .from(organizationSubscriptions)
    .where(
      and(
        eq(organizationSubscriptions.stripeCustomerId, customerId),
        eq(organizationSubscriptions.stripeSubscriptionId, subscription)
      )
    )
    .limit(1);

  const orgSub = orgSubResults[0];

  if (!orgSub) {
    throw new Error("Organization subscription not found");
  }

  // Update subscription status to past_due
  await db
    .update(organizationSubscriptions)
    .set({
      status: "past_due",
      updatedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
    })
    .where(eq(organizationSubscriptions.id, orgSub.id));

  return { success: true };
}

/**
 * Create Stripe checkout session for credit top-up
 */
export async function createCreditTopUpCheckout(params: {
  organizationId: number;
  credits: number;
  amountInCents: number;
  successUrl: string;
  cancelUrl: string;
  customerEmail?: string;
  userId?: number;
}) {
  const {
    organizationId,
    credits,
    amountInCents,
    successUrl,
    cancelUrl,
    customerEmail,
    userId,
  } = params;

  // Get existing customer ID if available
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const existingSub = await db
    .select()
    .from(organizationSubscriptions)
    .where(eq(organizationSubscriptions.organizationId, organizationId))
    .limit(1);

  const existingSubRecord = existingSub[0];

  // Create top-up record
  const topUpResult = await db.insert(creditTopUps).values({
    organizationId,
    credits,
    amountPaid: amountInCents,
    currency: "USD",
    status: "pending",
    purchasedBy: userId ?? null,
  });

  const topUpId = Number(topUpResult[0].insertId);
  if (!topUpId) throw new Error("Could not start credit checkout");

  const sessionParams: Stripe.Checkout.SessionCreateParams = {
    mode: "payment",
    payment_method_types: ["card"],
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: {
            name: `${credits} AI Credits`,
            description: `Top up your DojoFlow AI credits balance`,
          },
          unit_amount: amountInCents,
        },
        quantity: 1,
      },
    ],
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata: {
      type: "credit_top_up",
      organizationId: organizationId.toString(),
      credits: credits.toString(),
      topUpId: topUpId.toString(),
    },
  };

  // Add customer email if provided
  if (customerEmail && !existingSubRecord?.stripeCustomerId) {
    sessionParams.customer_email = customerEmail;
  }

  // Use existing customer if available
  if (existingSubRecord?.stripeCustomerId) {
    sessionParams.customer = existingSubRecord.stripeCustomerId;
  }

  const session = await stripe.checkout.sessions.create(sessionParams);

  // Update top-up with Stripe session ID
  await db
    .update(creditTopUps)
    .set({
      stripePaymentIntentId: session.id,
    })
    .where(eq(creditTopUps.id, topUpId));

  return {
    sessionId: session.id,
    url: session.url,
    topUpId,
  };
}

/**
 * Handle successful credit top-up payment
 */
export async function handleCreditTopUpComplete(
  session: Stripe.Checkout.Session
) {
  const { organizationId, credits, topUpId } = session.metadata as {
    organizationId: string;
    credits: string;
    topUpId: string;
  };

  if (!organizationId || !credits || !topUpId) {
    throw new Error("Missing metadata in checkout session");
  }

  if (
    session.mode !== "payment" ||
    session.status !== "complete" ||
    session.payment_status !== "paid"
  )
    throw new Error("Payment not confirmed");
  const connection = await getDb();
  if (!connection) throw new Error("Database not available");
  return connection.transaction(async db => {
    const orgId = Number(organizationId);
    await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .for("update");
    const [topUp] = await db
      .select()
      .from(creditTopUps)
      .where(
        and(
          eq(creditTopUps.id, Number(topUpId)),
          eq(creditTopUps.organizationId, orgId)
        )
      )
      .limit(1)
      .for("update");
    if (
      !topUp ||
      !topUp.stripePaymentIntentId ||
      ![session.id, session.payment_intent].includes(
        topUp.stripePaymentIntentId
      ) ||
      topUp.credits !== Number(credits) ||
      topUp.amountPaid !== session.amount_total ||
      topUp.currency.toLowerCase() !== session.currency
    )
      throw new Error("Payment does not match the credit purchase");
    if (topUp.status === "completed")
      return { success: true, creditsAdded: 0, newBalance: undefined };
    if (topUp.status !== "pending") throw new Error("Purchase not pending");
    // Update top-up status
    const now = new Date().toISOString().slice(0, 19).replace("T", " ");
    await db
      .update(creditTopUps)
      .set({
        status: "completed",
        completedAt: now,
      })
      .where(eq(creditTopUps.id, parseInt(topUpId)));

    // Add credits to balance
    const creditAmount = parseInt(credits);
    const existingResults = await db
      .select()
      .from(aiCreditBalance)
      .where(eq(aiCreditBalance.organizationId, parseInt(organizationId)))
      .limit(1)
      .for("update");

    const existing = existingResults[0];

    if (existing) {
      await db
        .update(aiCreditBalance)
        .set({
          balance: existing.balance + creditAmount,
          totalPurchased: existing.totalPurchased + creditAmount,
          updatedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
        })
        .where(eq(aiCreditBalance.organizationId, parseInt(organizationId)));
    } else {
      // Create new balance record
      await db.insert(aiCreditBalance).values({
        organizationId: parseInt(organizationId),
        balance: creditAmount,
        periodAllowance: 0,
        periodUsed: 0,
        totalPurchased: creditAmount,
        totalUsed: 0,
      });
    }

    // Log transaction
    const newBalance = existing
      ? existing.balance + creditAmount
      : creditAmount;
    await db.insert(aiCreditTransactions).values({
      organizationId: parseInt(organizationId),
      type: "purchase",
      amount: creditAmount,
      balanceAfter: newBalance,
      description: `Credit top-up: ${creditAmount} credits purchased`,
      metadata: JSON.stringify({
        topUpId: parseInt(topUpId),
        sessionId: session.id,
        amountPaid: session.amount_total,
      }),
    });

    return { success: true, creditsAdded: creditAmount, newBalance };
  });
}

export { stripe };

/**
 * Create Stripe checkout session for 7-day trial
 */
export async function createTrialCheckout(params: {
  organizationId: number;
  successUrl: string;
  cancelUrl: string;
  customerEmail?: string;
}) {
  const { organizationId, successUrl, cancelUrl, customerEmail } = params;

  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Check if organization already has a Stripe customer ID
  const existingSub = await db
    .select()
    .from(organizationSubscriptions)
    .where(eq(organizationSubscriptions.organizationId, organizationId))
    .limit(1);

  const existingSubRecord = existingSub[0];

  if (
    existingSubRecord?.stripeSubscriptionId &&
    existingSubRecord.status !== "cancelled"
  )
    throw new Error(
      "Manage your existing subscription through the billing portal."
    );
  const sessionParams: Stripe.Checkout.SessionCreateParams = {
    mode: "subscription",
    payment_method_types: ["card"],
    line_items: [
      // Recurring subscription: $49.99/month (charged after 7-day trial)
      {
        price_data: {
          currency: "usd",
          product_data: {
            name: "DojoFlow Pro — Monthly",
            description:
              "$49.99/month after your 7-day free trial. Cancel anytime.",
          },
          recurring: {
            interval: "month",
          },
          unit_amount: 4999, // $49.99/month
        },
        quantity: 1,
      },
    ],
    success_url: successUrl,
    cancel_url: cancelUrl,
    subscription_data: {
      trial_period_days: 7,
      trial_settings: {
        end_behavior: {
          missing_payment_method: "cancel",
        },
      },
      metadata: {
        organizationId: organizationId.toString(),
        trialType: "trial_7day",
      },
    },
    payment_method_collection: "always",
    metadata: {
      organizationId: organizationId.toString(),
      trialType: "trial_7day",
    },
  };

  // Add customer email if provided
  if (customerEmail && !existingSubRecord?.stripeCustomerId) {
    sessionParams.customer_email = customerEmail;
  }

  // Use existing customer if available
  if (existingSubRecord?.stripeCustomerId) {
    sessionParams.customer = existingSubRecord.stripeCustomerId;
  }

  const session = await stripe.checkout.sessions.create(sessionParams);

  return {
    sessionId: session.id,
    url: session.url,
  };
}
