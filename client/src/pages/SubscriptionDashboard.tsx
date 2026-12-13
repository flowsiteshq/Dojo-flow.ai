import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { Ledger, Problem, Waiting } from "@/components/Commerce";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

export default function SubscriptionDashboard() {
  const { user, loading } = useAuth();
  const organizationId = user?.activeOrgId || 0;
  const options = { enabled: !!organizationId, retry: false };
  const sub = trpc.subscription.getCurrentSubscription.useQuery(
    { organizationId },
    options
  );
  const credits = trpc.subscription.getCreditBalance.useQuery(
    { organizationId },
    options
  );
  const rows = trpc.subscription.getCreditTransactions.useQuery(
    { organizationId, limit: 10 },
    options
  );
  const portal = trpc.subscription.createBillingPortalSession.useMutation({
    onSuccess: ({ url }) => {
      if (url.startsWith("https://")) window.location.assign(url);
    },
  });
  const s = sub.data,
    balance = credits.data;
  const admin = sub.error?.data?.code === "FORBIDDEN";
  return (
    <Ledger
      title="Subscription"
      note="Your DojoFlow plan and AI credit balance."
      action={
        s?.stripeCustomerId ? (
          <button
            className="dc-btn primary"
            disabled={portal.isPending}
            onClick={() => portal.mutate({ organizationId })}
          >
            {portal.isPending ? "Opening…" : "Manage in Stripe"}
            <ArrowUpRight size={17} />
          </button>
        ) : !sub.isError && !sub.isLoading && organizationId ? (
          <Link className="dc-btn primary" to="/pricing">
            Compare plans
          </Link>
        ) : null
      }
    >
      {(portal.isError ||
        (portal.data && !portal.data.url.startsWith("https://"))) && (
        <Problem text="The billing portal couldn’t be opened. Please try again or contact support." />
      )}
      {loading || sub.isLoading ? (
        <Waiting />
      ) : !organizationId ? (
        <Problem text="Select a school to manage your subscription." />
      ) : sub.isError ? (
        <Problem
          text={
            admin
              ? "A school owner or admin can manage this subscription."
              : "Subscription details unavailable."
          }
          onRetry={() => sub.refetch()}
        />
      ) : (
        <>
          <div className="dc-grid">
            <section className="dc-panel">
              <p>Current plan</p>
              <strong className="dc-stat">
                {s?.plan?.name || "No linked plan"}
              </strong>
              {s ? (
                <p>
                  {s.status.replaceAll("_", " ")} · {s.billingCycle}
                  {s.currentPeriodEnd
                    ? " · Period ends " +
                      new Date(s.currentPeriodEnd).toLocaleDateString()
                    : ""}
                </p>
              ) : (
                <p>No DojoFlow subscription is linked to this school.</p>
              )}
            </section>
            <section className="dc-panel">
              <p>AI credits available</p>
              {credits.isLoading ? (
                <Waiting />
              ) : credits.isError ? (
                <Problem
                  text="Balance unavailable."
                  onRetry={() => credits.refetch()}
                />
              ) : (
                <>
                  <strong className="dc-stat">
                    {balance?.balance.toLocaleString() ?? "—"}
                  </strong>
                  <p>
                    {balance
                      ? balance.periodUsed.toLocaleString() +
                        " used this period · " +
                        balance.periodAllowance.toLocaleString() +
                        " allowance"
                      : "No credit balance recorded."}
                  </p>
                </>
              )}
            </section>
          </div>
          <section className="dc-panel">
            <div className="dc-row">
              <h2>Latest credit activity</h2>
              <Link className="dc-link" to="/billing/credits">
                Full history →
              </Link>
            </div>
            {rows.isError ? (
              <Problem
                text="Activity unavailable."
                onRetry={() => rows.refetch()}
              />
            ) : rows.isLoading ? (
              <Waiting />
            ) : rows.data?.length ? (
              <ul className="dc-list">
                {rows.data.map(row => (
                  <li key={row.id}>
                    <div>
                      <strong>
                        {row.description ||
                          row.taskType?.replaceAll("_", " ") ||
                          row.type}
                      </strong>
                      <p>{new Date(row.createdAt).toLocaleString()}</p>
                    </div>
                    <div>
                      <strong>
                        {row.type === "deduction" ? "−" : "+"}
                        {Math.abs(row.amount).toLocaleString()}
                      </strong>
                      <p>{row.balanceAfter.toLocaleString()} remaining</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No credit activity recorded.</p>
            )}
          </section>
        </>
      )}
    </Ledger>
  );
}
