import { router } from "./_core/trpc";
import { billingOwnerProcedure } from "./commerceAccess";
import { paymentProcessorApplication } from "../drizzle/schema";
import { eq, and, desc } from "drizzle-orm";
import { TRPCError } from "@trpc/server";

// Merchant applications must use a provider-hosted page. Do not accept
// identity documents, bank details or unstructured draft JSON on this server.
function applicationLink() {
  try {
    const url = new URL(process.env.PC_BANK_CARD_APPLICATION_URL || "");
    if (url.protocol === "https:" && !url.username && !url.password)
      return url.href;
  } catch {}
  return null;
}
export const pcBankCardRouter = router({
  getStatus: billingOwnerProcedure.query(async ({ ctx }) => {
    if (!ctx.db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE" });
    const t = paymentProcessorApplication;
    const [record] = await ctx.db
      .select({
        status: t.status,
        currentStep: t.currentStep,
        submittedAt: t.submittedAt,
      })
      .from(t)
      .where(
        and(
          eq(t.organizationId, ctx.currentOrganizationId),
          eq(t.processor, "PC_BANK_CARD")
        )
      )
      .orderBy(desc(t.updatedAt))
      .limit(1);
    const url = applicationLink();
    return {
      status: record?.status ?? "DRAFT",
      currentStep: record?.currentStep ?? 1,
      submittedAt: record?.submittedAt ?? null,
      started: !!record,
      available: !!url,
      url,
    };
  }),
});
