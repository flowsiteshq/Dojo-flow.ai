import { Link } from "react-router-dom";
import { ArrowUpRight, CreditCard } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

// This panel is informational. Starting a subscription and managing a payment
// method must not have the same action or initiate checkout implicitly.
export function BillingTab() {
  const { user } = useAuth();
  const organizationId = user?.activeOrgId ?? 0;
  const enabled =
    !!organizationId &&
    ["admin", "owner"].includes(user?.organizationRole ?? "");
  const summary = trpc.subscription.getBillingSnapshot.useQuery(
    { organizationId },
    { enabled, retry: false }
  );
  const plan = summary.data;
  const method = trpc.subscription.getDefaultPaymentMethod.useQuery(
    { organizationId },
    {
      enabled: enabled && !!plan?.stripeCustomerId,
      retry: false,
    }
  );
  if (!enabled)
    return (
      <p>Only a school owner or administrator can manage subscriptions.</p>
    );
  if (summary.isLoading) return <p role="status">Loading subscription…</p>;
  if (summary.isError || !plan)
    return (
      <p role="alert">
        Couldn’t verify your subscription.{" "}
        <button className="df-btn" onClick={() => summary.refetch()}>
          Retry
        </button>
      </p>
    );
  const card = method.data;
  const renewal = plan.renewalDate ? new Date(plan.renewalDate) : null;
  return (
    <>
      <div className="df-heading">
        <h2>{plan.planName}</h2>
        <span>{plan.status.replaceAll("_", " ")}</span>
      </div>
      {renewal && Number.isFinite(renewal.getTime()) && (
        <p>Current period ends {renewal.toLocaleDateString()}</p>
      )}
      {plan.monthlyCreditsIncluded > 0 && (
        <p>
          {plan.monthlyCreditsIncluded.toLocaleString()} credits included per
          month
        </p>
      )}
      {plan.stripeCustomerId && (
        <p>
          {card ? (
            <>
              <CreditCard size={16} aria-hidden="true" />{" "}
              {card.brand.toUpperCase()} ending in {card.last4} · Expires{" "}
              {card.expMonth}/{card.expYear}
            </>
          ) : method.isLoading ? (
            "Checking payment method…"
          ) : (
            "Check your payment method in the billing portal."
          )}
        </p>
      )}
      <Link className="df-btn df-red" to="/subscription">
        Manage plan and billing <ArrowUpRight size={16} />
      </Link>
      {!plan.stripeSubscriptionId && (
        <Link className="df-btn" to="/pricing">
          Compare plans
        </Link>
      )}
      <Link className="df-btn" to="/billing/credits">
        Review credit history
      </Link>
    </>
  );
}
