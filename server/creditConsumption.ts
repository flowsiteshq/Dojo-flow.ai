/**
 * Credit Consumption Service
 * 
 * Handles credit deduction, balance checks, and transaction logging
 * for all AI-powered operations (Kai chat, SMS, email, calls).
 */

import { getDb } from "./db";
import { aiCreditBalance, aiCreditTransactions, organizations } from "../drizzle/schema";
import { eq } from "drizzle-orm";

/**
 * Credit costs for different operation types
 */
export const CREDIT_COSTS = {
  KAI_CHAT: 1,           // 1 credit per message
  SMS: 1,                // 1 credit per SMS
  EMAIL: 2,              // 2 credits per email
  CALL_PER_MINUTE: 10,   // 10 credits per minute of call
} as const;

/**
 * Task types for credit transactions (matching schema enums)
 */
export type TaskType = 
  | 'kai_chat'
  | 'ai_sms'
  | 'ai_email'
  | 'ai_phone_call'
  | 'automation'
  | 'data_analysis'
  | 'other';

/**
 * Credit balance thresholds
 */
export const CREDIT_THRESHOLDS = {
  WARNING: 50,   // Show warning below this
  CRITICAL: 10,  // Show critical alert below this
  BLOCKING: 0,   // Block operations at this level
} as const;

/**
 * Check if organization has sufficient credits for an operation
 */
export async function checkSufficientBalance(
  organizationId: number,
  requiredCredits: number
): Promise<{ sufficient: boolean; currentBalance: number; message?: string }> {
  const db = await getDb();
  if (!db) {
    return {
      sufficient: false,
      currentBalance: 0,
      message: "Database not available",
    };
  }

  const balance = await db
    .select()
    .from(aiCreditBalance)
    .where(eq(aiCreditBalance.organizationId, organizationId))
    .limit(1);

  if (!balance || balance.length === 0) {
    return {
      sufficient: false,
      currentBalance: 0,
      message: "No credit balance found. Please contact support.",
    };
  }

  const currentBalance = balance[0].balance;

  if (currentBalance < requiredCredits) {
    return {
      sufficient: false,
      currentBalance,
      message: `Insufficient credits. Required: ${requiredCredits}, Available: ${currentBalance}. Please top up your credits.`,
    };
  }

  // Warn if balance is getting low
  if (currentBalance - requiredCredits < CREDIT_THRESHOLDS.WARNING) {
    return {
      sufficient: true,
      currentBalance,
      message: `Warning: Low credit balance. ${currentBalance - requiredCredits} credits remaining after this operation.`,
    };
  }

  return {
    sufficient: true,
    currentBalance,
  };
}

/**
 * Deduct credits from organization balance and log transaction
 */
export async function deductCredits(params: {
  organizationId: number;
  amount: number;
  taskType: TaskType;
  description: string;
  metadata?: Record<string, any>;
}): Promise<{ success: boolean; newBalance: number; transactionId?: number; error?: string }> {
  const { organizationId, amount, taskType, description, metadata } = params;

  try {
    const db = await getDb();
    if (!db) {
      return {
        success: false,
        newBalance: 0,
        error: "Database not available",
      };
    }

    if(!Number.isSafeInteger(amount)||amount<=0)throw new Error("Invalid credit cost.");
    return await db.transaction(async tx=>{
      const [row]=await tx.select().from(aiCreditBalance).where(eq(aiCreditBalance.organizationId,organizationId)).limit(1).for("update");
      if(!row||row.balance<amount)return {success:false,newBalance:row?.balance??0,error:"Insufficient credits."};
      const newBalance=row.balance-amount;
      await tx.update(aiCreditBalance).set({balance:newBalance,periodUsed:row.periodUsed+amount,totalUsed:row.totalUsed+amount}).where(eq(aiCreditBalance.organizationId,organizationId));
      const [entry]=await tx.insert(aiCreditTransactions).values({organizationId,type:'deduction',amount:-amount,taskType,description,metadata:metadata?JSON.stringify(metadata):null,balanceAfter:newBalance});
      return {success:true,newBalance,transactionId:Number(entry.insertId)};
    });
  } catch (error) {
    console.error("[CreditConsumption] Error deducting credits:", error);
    return {
      success: false,
      newBalance: 0,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    };
  }
}

/**
 * Add credits to organization balance (for top-ups, subscriptions)
 */
export async function addCredits(params: {
  organizationId: number;
  amount: number;
  source: 'subscription' | 'top_up' | 'refund' | 'bonus';
  description: string;
  metadata?: Record<string, any>;
}): Promise<{ success: boolean; newBalance: number; transactionId?: number; error?: string }> {
  const { organizationId, amount, source, description, metadata } = params;

  try {
    const db = await getDb();
    if (!db) {
      return {
        success: false,
        newBalance: 0,
        error: "Database not available",
      };
    }

    if (!Number.isSafeInteger(amount) || amount <= 0) {
      return { success: false, newBalance: 0, error: "Invalid credit amount" };
    }
    return await db.transaction(async tx => {
      const [balance] = await tx.select().from(aiCreditBalance)
        .where(eq(aiCreditBalance.organizationId, organizationId)).limit(1).for("update");
      if (!balance) return { success: false, newBalance: 0, error: "No credit balance found" };

      const newBalance = balance.balance + amount;
      await tx.update(aiCreditBalance).set({
        balance: newBalance,
        totalPurchased: balance.totalPurchased + (source === 'top_up' ? amount : 0),
      }).where(eq(aiCreditBalance.organizationId, organizationId));

      const [entry] = await tx.insert(aiCreditTransactions).values({
        organizationId,
        type: source === 'subscription' ? 'allocation' : source === 'top_up' ? 'purchase' : source,
        amount, description, balanceAfter: newBalance,
        metadata: metadata ? JSON.stringify(metadata) : null,
      });
      return { success: true, newBalance, transactionId: Number(entry.insertId) };
    });
  } catch (error) {
    console.error("[CreditConsumption] Error adding credits:", error);
    return {
      success: false,
      newBalance: 0,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    };
  }
}

/**
 * Get current credit balance for organization
 */
export async function getCreditBalance(organizationId: number): Promise<{
  creditsRemaining: number;
  creditsUsed: number;
  planAllowance: number;
  renewalDate: Date | null;
}> {
  const db = await getDb();
  if (!db) throw new Error("Credit balance unavailable.");
  const [known] = await db.select().from(aiCreditBalance)
    .where(eq(aiCreditBalance.organizationId, organizationId)).limit(1);
  if (known) return presentBalance(known);

  // Preserve the existing starter allowance, but serialize first reads on the
  // school record. The balance table's organization index is not unique.
  return db.transaction(async tx => {
    const [school] = await tx.select({id:organizations.id}).from(organizations)
      .where(eq(organizations.id, organizationId)).for("update");
    if (!school) throw new Error("School unavailable.");
    const [existing] = await tx.select().from(aiCreditBalance)
      .where(eq(aiCreditBalance.organizationId, organizationId)).limit(1).for("update");
    if (existing) return presentBalance(existing);
    const now = new Date();
    const nextReset = new Date(now.getTime() + 30 * 86400000);
    const stamp = (d: Date) => d.toISOString().slice(0,19).replace("T"," ");
    await tx.insert(aiCreditBalance).values({
      organizationId, balance: 1000, periodAllowance: 1000,
      lastResetAt: stamp(now), nextResetAt: stamp(nextReset),
      createdAt: stamp(now), updatedAt: stamp(now),
    });
    return {creditsRemaining:1000, creditsUsed:0, planAllowance:1000, renewalDate:nextReset};
  });
}

function presentBalance(row: typeof aiCreditBalance.$inferSelect) {
  return {
    creditsRemaining: row.balance,
    creditsUsed: row.periodUsed,
    planAllowance: row.periodAllowance,
    renewalDate: row.nextResetAt ? new Date(row.nextResetAt) : null,
  };
}
