import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { Ledger, Problem, Waiting } from "@/components/Commerce";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

const pageSize = 25;
const types = [
  "kai_chat",
  "ai_sms",
  "ai_email",
  "ai_phone_call",
  "automation",
  "data_analysis",
  "other",
] as const;
type Task = (typeof types)[number];
const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export default function CreditTransactions() {
  const { user, loading } = useAuth();
  const organizationId = user?.activeOrgId || 0;
  const options = { enabled: !!organizationId, retry: false };
  const [page, setPage] = useState(0);
  const [days, setDays] = useState(0);
  const [task, setTask] = useState<Task | "">("");
  const [amount, setAmount] = useState(1000);
  const startDate = useMemo(
    () => (days ? new Date(Date.now() - days * 86400000) : undefined),
    [days]
  );
  const balance = trpc.subscription.getCreditBalance.useQuery(
    { organizationId },
    options
  );
  const pricing = trpc.subscription.getCreditTopUpPricing.useQuery();
  const rows = trpc.subscription.getCreditTransactions.useQuery(
    {
      organizationId,
      offset: page * pageSize,
      limit: pageSize + 1,
      startDate,
      taskType: task || undefined,
    },
    options
  );
  const buy = trpc.subscription.createCreditTopUpCheckout.useMutation({
    onSuccess: ({ url }) => {
      if (url?.startsWith("https://")) window.location.assign(url);
    },
  });
  const transactions = rows.data?.slice(0, pageSize) ?? [];
  const choice = pricing.data?.tiers.find(t => t.credits === amount);
  const canPurchase =
    user?.organizationRole === "owner" || user?.organizationRole === "admin";
  return (
    <Ledger
      title="Credit history"
      note="Track AI usage, allocations and purchases."
      action={
        <Link className="dc-btn" to="/subscription">
          View plan
        </Link>
      }
    >
      {loading ? (
        <Waiting />
      ) : !organizationId ? (
        <Problem text="Select a school to see its credit history." />
      ) : (
        <>
          <div className="dc-grid">
            <section className="dc-panel">
              <p>Available credits</p>
              {balance.isLoading ? (
                <Waiting />
              ) : balance.isError ? (
                <Problem
                  text="Couldn’t load your balance."
                  onRetry={() => balance.refetch()}
                />
              ) : (
                <>
                  <span className="dc-stat">
                    {balance.data?.balance.toLocaleString() ?? "—"}
                  </span>
                  <p>
                    {balance.data
                      ? balance.data.totalPurchased.toLocaleString() +
                        " purchased · " +
                        balance.data.totalUsed.toLocaleString() +
                        " used to date"
                      : "No credit balance recorded."}
                  </p>
                </>
              )}
            </section>
            {canPurchase && (
              <section className="dc-panel">
                <h2>Add credits</h2>
                {pricing.isLoading ? (
                  <Waiting />
                ) : pricing.isError ? (
                  <Problem
                    text="Pricing unavailable."
                    onRetry={() => pricing.refetch()}
                  />
                ) : (
                  <>
                    <label>
                      One-time purchase
                      <select
                        value={amount}
                        disabled={buy.isPending}
                        onChange={e => setAmount(Number(e.target.value))}
                      >
                        {pricing.data?.tiers.map(t => (
                          <option key={t.credits} value={t.credits}>
                            {t.credits.toLocaleString()} credits ·{" "}
                            {money.format(t.price / 100)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      disabled={!choice || buy.isPending}
                      className="dc-btn primary"
                      onClick={() =>
                        buy.mutate({ organizationId, credits: amount })
                      }
                    >
                      {buy.isPending ? "Opening…" : "Continue to Stripe"}
                      <ArrowUpRight size={16} />
                    </button>
                    {(buy.isError ||
                      (buy.isSuccess &&
                        !buy.data?.url?.startsWith("https://"))) && (
                      <Problem text="Checkout couldn’t be opened. No charge was confirmed." />
                    )}
                  </>
                )}
              </section>
            )}
          </div>
          <section className="dc-panel">
            <div className="dc-row">
              <h2>Transactions</h2>
              <button
                className="dc-link"
                onClick={() => {
                  void rows.refetch();
                  void balance.refetch();
                }}
              >
                Refresh
              </button>
            </div>
            <div className="dc-tools">
              <select
                aria-label="Date range"
                value={days}
                onChange={e => {
                  setPage(0);
                  setDays(Number(e.target.value));
                }}
              >
                <option value={0}>All dates</option>
                {[7, 30, 90].map(n => (
                  <option key={n} value={n}>
                    Last {n} days
                  </option>
                ))}
              </select>
              <select
                aria-label="Activity type"
                value={task}
                onChange={e => {
                  setPage(0);
                  setTask(e.target.value as Task | "");
                }}
              >
                <option value="">All activities</option>
                {types.map(t => (
                  <option key={t} value={t}>
                    {t.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </div>
            {rows.isLoading ? (
              <Waiting />
            ) : rows.isError ? (
              <Problem
                text="Transaction history requires school admin access."
                onRetry={() => rows.refetch()}
              />
            ) : transactions.length ? (
              <ul className="dc-list">
                {transactions.map(row => (
                  <li key={row.id}>
                    <div>
                      <strong>
                        {row.description ||
                          row.taskType?.replaceAll("_", " ") ||
                          row.type}
                      </strong>
                      <p>
                        {new Date(row.createdAt).toLocaleString()} · {row.type}
                      </p>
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
              <p>No matching transactions.</p>
            )}
            {(page > 0 || (rows.data?.length ?? 0) > pageSize) && (
              <div className="dc-row">
                <button
                  className="dc-btn"
                  disabled={!page}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </button>
                <p>Page {page + 1}</p>
                <button
                  className="dc-btn"
                  disabled={(rows.data?.length ?? 0) <= pageSize}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </Ledger>
  );
}
