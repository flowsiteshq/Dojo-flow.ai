import { Link, useSearchParams } from "react-router-dom";
import { useState } from "react";
import { Download, RefreshCw, Settings2 } from "lucide-react";
import { Ledger, Problem, Waiting } from "@/components/Commerce";
import { useModal } from "@/contexts/ModalContext";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

export function billingCsv(rows: unknown[][]) {
  return rows
    .map(row =>
      row
        .map(raw => {
          const value = String(raw ?? "");
          return (
            '"' +
            (/^[\t\r\n]|^\s*[=+@-]/.test(value) ? "'" : "") +
            value.replaceAll('"', '""') +
            '"'
          );
        })
        .join(",")
    )
    .join("\r\n");
}

function download(rows: unknown[][], filename = "provider-events.csv") {
  const csv = billingCsv(rows);
  const href = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" })
  );
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const dueLabel = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const perPage = 12;
function TuitionLedger() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const overdue = params.get("filter") === "overdue";
  const { user, loading } = useAuth();
  const organizationId = user?.activeOrgId || 0;
  const ledger = trpc.billing.getOpenTuition.useQuery(
    { organizationId },
    {
      enabled: !!organizationId,
      retry: false,
      refetchOnWindowFocus: true,
    }
  );
  const invoices = ledger.data;
  const matches = (invoices ?? []).filter(
    row =>
      (!overdue || row.overdue) &&
      [row.name, "#" + row.id]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase())
  );
  const total = matches.reduce((amount, row) => amount + row.amountCents, 0);
  const pages = Math.ceil(matches.length / perPage);
  const current = Math.max(0, Math.min(page, pages - 1));
  const changeFilter = (value: boolean) => {
    const next = new URLSearchParams(params);
    if (value) next.set("filter", "overdue");
    else next.delete("filter");
    setParams(next, { replace: true });
    setPage(0);
  };
  return (
    <section className="dc-panel" aria-labelledby="tuition-heading">
      <div className="dc-row">
        <div>
          <h2 id="tuition-heading">
            {overdue ? "Overdue tuition" : "Open tuition"}
          </h2>
          <p>Review the student’s profile to contact them or their guardian.</p>
        </div>
        <button
          className="dc-btn"
          disabled={ledger.isFetching || !organizationId}
          onClick={() => ledger.refetch()}
        >
          <RefreshCw
            size={16}
            className={ledger.isFetching ? "animate-spin" : ""}
          />
          Refresh tuition
        </button>
      </div>
      {loading || ledger.isLoading ? (
        <Waiting text="Loading tuition…" />
      ) : !organizationId ? (
        <Problem text="Select an active school to view tuition." />
      ) : ledger.isError || !invoices ? (
        <Problem
          text={
            ledger.error?.data?.code === "FORBIDDEN"
              ? "Tuition is restricted to school owners and admins."
              : "Tuition records are unavailable. No balance can be confirmed."
          }
          onRetry={() => ledger.refetch()}
        />
      ) : (
        <>
          <div className="dc-tools">
            <input
              type="search"
              value={query}
              aria-label="Find student or tuition entry"
              placeholder="Search by student or entry number"
              onChange={e => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
            <select
              aria-label="Tuition status"
              value={overdue ? "overdue" : "open"}
              onChange={e => changeFilter(e.target.value === "overdue")}
            >
              <option value="open">All open ({invoices.length})</option>
              <option value="overdue">
                Overdue ({invoices.filter(i => i.overdue).length})
              </option>
            </select>
            <button
              className="dc-btn"
              disabled={!matches.length}
              onClick={() =>
                download(
                  [
                    [
                      "Entry",
                      "Student",
                      "Due date",
                      "Status",
                      "Open amount (USD)",
                    ],
                    ...matches.map(row => [
                      row.id,
                      row.name,
                      row.due,
                      row.overdue ? "Overdue" : "Pending",
                      (row.amountCents / 100).toFixed(2),
                    ]),
                  ],
                  overdue ? "overdue-tuition.csv" : "open-tuition.csv"
                )
              }
            >
              <Download size={16} />
              Export tuition CSV
            </button>
          </div>
          {matches.length ? (
            <div>
              <div className="dc-row dc-total" aria-live="polite">
                <strong>
                  {matches.length.toLocaleString()}{" "}
                  {matches.length === 1 ? "entry" : "entries"}
                </strong>
                <strong>
                  {money.format(total / 100)} {overdue ? "overdue" : "open"}
                </strong>
              </div>
              <ul className="dc-list dc-tuition">
                {matches
                  .slice(current * perPage, (current + 1) * perPage)
                  .map(row => (
                    <li key={row.id}>
                      <div>
                        <strong>{row.name}</strong>
                        <p>
                          #{row.id} · Due{" "}
                          <time dateTime={row.due}>
                            {dueLabel.format(new Date(row.due + "T00:00:00Z"))}
                          </time>
                        </p>
                      </div>
                      <strong className="dc-amount">
                        {money.format(row.amountCents / 100)}
                      </strong>
                      <span
                        className={"dc-pill " + (row.overdue ? "warn" : "")}
                      >
                        {row.overdue ? "Overdue" : "Pending"}
                      </span>
                      <Link
                        className="dc-link"
                        to={"/students/" + row.studentId}
                        aria-label={
                          "Open " + row.name + "’s profile for follow-up"
                        }
                      >
                        Contact details →
                      </Link>
                    </li>
                  ))}
              </ul>
            </div>
          ) : (
            <div className="dc-state" role="status">
              {query
                ? "No matching tuition entries."
                : overdue
                  ? "No overdue tuition."
                  : "No open tuition entries."}
              {(query || overdue) && (
                <button
                  className="dc-link"
                  onClick={() => {
                    setQuery("");
                    changeFilter(false);
                  }}
                >
                  View all open
                </button>
              )}
            </div>
          )}
          {pages > 1 && (
            <div className="dc-row">
              <button
                className="dc-btn"
                disabled={!current}
                onClick={() => setPage(current - 1)}
              >
                Previous
              </button>
              <p>
                Page {current + 1} of {pages}
              </p>
              <button
                className="dc-btn"
                disabled={current === pages - 1}
                onClick={() => setPage(current + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default function Billing() {
  const { openSettings } = useModal();
  const provider = trpc.paymentProvider.getStatus.useQuery(undefined, {
    retry: false,
  });
  const events = trpc.paymentProvider.getEvents.useQuery(
    { limit: 100 },
    { retry: false }
  );
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const shown = (events.data?.events ?? []).filter(
    e =>
      (!status || e.status === status) &&
      [e.id, e.eventType, e.linkedInvoiceId]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase())
  );
  const refresh = () => {
    void events.refetch();
    void provider.refetch();
  };
  const loading = provider.isFetching || events.isFetching;
  return (
    <Ledger
      title="Billing"
      note="Student tuition, payment settings and provider activity."
      action={
        <button
          className="dc-btn primary"
          onClick={() => openSettings("payments")}
        >
          <Settings2 size={17} />
          Payment settings
        </button>
      }
    >
      <TuitionLedger />
      {provider.isLoading ? (
        <Waiting />
      ) : provider.isError ? (
        <Problem
          text="Provider status unavailable. Check your school admin permissions."
          onRetry={refresh}
        />
      ) : (
        <div className="dc-grid">
          <section className="dc-panel">
            <p>Payment provider</p>
            <span className="dc-stat">
              {provider.data?.provider || "Not linked"}
            </span>
            <p>
              {provider.data?.connected
                ? "Connected · " + provider.data.environment
                : "Open payment settings to connect a processor."}
            </p>
          </section>
          <section className="dc-panel">
            <p>Recurring billing preference</p>
            <span className="dc-stat">
              {provider.data?.billingSettings?.recurringEnabled
                ? "Enabled"
                : "Off"}
            </span>
            <p>
              {provider.data?.billingSettings?.billingCadence?.replaceAll(
                "_",
                " "
              ) || "No cadence selected"}
            </p>
          </section>
          <section className="dc-panel">
            <p>Failed events</p>
            <span className="dc-stat">
              {events.data
                ? events.data.events.filter(e => e.status === "failed").length
                : "—"}
            </span>
            <p>
              Among the latest {events.data?.events.length ?? "available"}{" "}
              provider records
            </p>
          </section>
        </div>
      )}
      <section className="dc-panel">
        <div className="dc-row">
          <div>
            <h2>Provider events</h2>
            <p>
              Last 100 records, including tests. These are not verified
              payments.
            </p>
          </div>
          <button className="dc-btn" disabled={loading} onClick={refresh}>
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>
        {events.isError ? (
          <Problem text="Couldn’t load provider events." onRetry={refresh} />
        ) : events.isLoading ? (
          <Waiting />
        ) : events.data?.events.length ? (
          <>
            <div className="dc-tools">
              <input
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search event type, ID or invoice"
                aria-label="Find event"
              />
              <select
                aria-label="Event status"
                value={status}
                onChange={e => setStatus(e.target.value)}
              >
                <option value="">All statuses</option>
                {["received", "processed", "failed"].map(s => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <button
                className="dc-btn"
                disabled={!shown.length}
                onClick={() =>
                  download([
                    ["ID", "Event", "Status", "Received", "Invoice"],
                    ...shown.map(e => [
                      e.id,
                      e.eventType,
                      e.status,
                      e.receivedAt,
                      e.linkedInvoiceId,
                    ]),
                  ])
                }
              >
                <Download size={16} />
                Export CSV
              </button>
            </div>
            {shown.length ? (
              <ul className="dc-list">
                {shown.map(e => (
                  <li key={e.id}>
                    <div>
                      <strong>{e.eventType}</strong>
                      <p>
                        #{e.id} · {new Date(e.receivedAt).toLocaleString()}
                        {e.linkedInvoiceId
                          ? " · Invoice #" + e.linkedInvoiceId
                          : ""}
                      </p>
                    </div>
                    <span
                      className={
                        "dc-pill " + (e.status === "failed" ? "warn" : "")
                      }
                    >
                      {e.status}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <button
                className="dc-btn"
                onClick={() => {
                  setSearch("");
                  setStatus("");
                }}
              >
                No matches · Clear filters
              </button>
            )}
          </>
        ) : (
          <div className="dc-state">
            No provider events recorded for this school.
          </div>
        )}
      </section>
    </Ledger>
  );
}
