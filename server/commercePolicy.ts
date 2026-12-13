import { TRPCError } from "@trpc/server";
import type Stripe from "stripe";

export function assertSchool(
  current: number | null | undefined,
  requested: number
) {
  if (!Number.isSafeInteger(current) || !current || current !== requested) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Select your active school to continue.",
    });
  }
}

type Checkout = Pick<
  Stripe.Checkout.Session,
  | "metadata"
  | "mode"
  | "status"
  | "payment_status"
  | "subscription"
  | "customer"
>;
export function completedSubscription(
  session: Checkout,
  organizationId: number
) {
  return (
    Number.isSafeInteger(organizationId) &&
    organizationId > 0 &&
    session.metadata?.organizationId === String(organizationId) &&
    session.mode === "subscription" &&
    session.status === "complete" &&
    typeof session.customer === "string" &&
    !!session.customer &&
    typeof session.subscription === "string" &&
    !!session.subscription &&
    (session.payment_status === "paid" ||
      (session.payment_status === "no_payment_required" &&
        session.metadata.trialType === "trial_7day"))
  );
}

export function billingOrigin() {
  const domain = process.env.RAILWAY_PUBLIC_DOMAIN;
  const configured =
    process.env.VITE_FRONTEND_URL ||
    process.env.VITE_APP_URL ||
    (domain && "https://" + domain);
  if (configured) {
    const url = new URL(configured);
    if (
      url.protocol === "https:" ||
      (process.env.NODE_ENV !== "production" && url.hostname === "localhost")
    )
      return url.origin;
  } else if (process.env.NODE_ENV !== "production")
    return "http://localhost:3000";
  throw new TRPCError({
    code: "PRECONDITION_FAILED",
    message: "Billing return URL not configured.",
  });
}
