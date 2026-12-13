import { useState } from "react";
import { Link, useLocation, useSearchParams, useNavigate, useParams } from "react-router-dom";
import { ArrowUpRight, ArrowLeft } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useTheme } from "@/contexts/ThemeContext";
import MasterDashboardLayout from "./MasterDashboardLayout";
import { Empty, QueryState } from "./GrowthWorkspace";
const labels = {
  all: "All schools",
  onboarding: "Onboarding",
  "at-risk": "At risk",
  trial: "Trial",
  active: "Active",
  past_due: "Past due",
  cancelled: "Cancelled",
  inactive: "Inactive",
};
type Filter = keyof typeof labels;
const date = (value: string | null | undefined) =>
  !value || isNaN(Date.parse(value)) ? "—" : new Date(value).toLocaleDateString();
const format = (value: string) => value.replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
const per = 20;
function Pager({ total, offset, onChange }: { total: number; offset: number; onChange: (offset: number) => void }) {
  return (
    <div className="gf-between">
      <small>
        {total ? Math.min(offset + 1, total) : 0}–{Math.min(offset + per, total)} of {total}
      </small>
      <div className="gf-row">
        <button className="gf-btn" disabled={offset <= 0} onClick={() => onChange(Math.max(0, offset - per))}>
          Previous
        </button>
        <button className="gf-btn" disabled={offset + per >= total} onClick={() => onChange(offset + per)}>
          Next
        </button>
      </div>
    </div>
  );
}
function Directory({ billing = false, recent = false }: { billing?: boolean; recent?: boolean }) {
  const { pathname } = useLocation(),
    [params] = useSearchParams(),
    go = useNavigate();
  const incoming = params.get("status") || "all";
  const status: Filter = recent
    ? "all"
    : pathname.endsWith("/onboarding")
      ? "onboarding"
      : pathname.endsWith("/at-risk")
        ? "at-risk"
        : Object.hasOwn(labels, incoming)
          ? (incoming as Filter)
          : "all";
  const search = recent ? "" : (params.get("q") || "").slice(0, 120);
  const offset = recent ? 0 : Math.max(0, Math.min(parseInt(params.get("offset") || "0", 10) || 0, 10000000));
  const [term, setTerm] = useState(search);
  const query = trpc.masterDashboard.getSchools.useQuery(
    { status, search, offset, limit: recent ? 5 : per },
    { retry: false }
  );
  const apply = (filter: Filter, keyword: string, start = 0) => {
    const args = new URLSearchParams({ status: filter });
    if (keyword) args.set("q", keyword);
    if (start) args.set("offset", String(start));
    go((billing ? "/master/billing" : "/master/schools") + "?" + args);
  };
  return (
    <section className="gf-card">
      {recent ? (
        <div className="gf-between">
          <h2>Newest schools</h2>
          <Link className="gf-more" to="/master/schools">
            View all
          </Link>
        </div>
      ) : (
        <>
          {billing && (
            <p>
              School plan and subscription status on file. Open a school for its latest recorded billing cycle. This is
              not a payment ledger.
            </p>
          )}
          <form
            onSubmit={e => {
              e.preventDefault();
              apply(status, term.trim());
            }}
            className="gf-stack"
          >
            <div className="gf-pair">
              <label>
                School name
                <input
                  value={term}
                  type="search"
                  maxLength={120}
                  onChange={e => setTerm(e.target.value)}
                  placeholder="Find a school"
                />
              </label>
              <label>
                View
                <select value={status} onChange={e => apply(e.target.value as Filter, term.trim())}>
                  {Object.entries(labels).map(([key, label]) => (
                    <option value={key} key={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="gf-row">
              <button className="gf-btn gf-primary">Search</button>
              {(search || status !== "all" || term) && (
                <button
                  type="button"
                  className="gf-btn"
                  onClick={() => {
                    setTerm("");
                    apply("all", "");
                  }}
                >
                  Reset
                </button>
              )}
            </div>
          </form>
        </>
      )}
      {!query.data ? (
        <QueryState query={query} label="school records" />
      ) : (
        <>
          {!query.data.schools.length ? (
            <Empty title="No schools found" />
          ) : (
            <div className="gf-list">
              {query.data.schools.map(row => (
                <Link key={row.id} className="gf-line" to={"/master/schools/" + row.id}>
                  <div className="gf-flex">
                    <b>
                      {row.name} <ArrowUpRight size={15} />
                    </b>
                    <span>
                      {[row.city, row.state].filter(Boolean).join(", ") || "School #" + row.id} ·{" "}
                      {row.plan || "No plan recorded"}
                    </span>
                  </div>
                  <small>
                    {billing && row.status === "trial"
                      ? "Trial ends " + date(row.trialEndsAt)
                      : status === "onboarding"
                        ? format(row.onboarding)
                        : "Joined " + date(row.joinedDate)}
                  </small>
                  <span className={row.status === "active" ? "gf-good" : "gf-caption"}>{labels[row.status]}</span>
                </Link>
              ))}
            </div>
          )}
          {!recent && (
            <Pager total={query.data.total} offset={offset} onChange={start => apply(status, search, start)} />
          )}
        </>
      )}
    </section>
  );
}
function Stats({ analytics = false }: { analytics?: boolean }) {
  const query = trpc.masterDashboard.getStats.useQuery(undefined, { retry: false });
  if (!query.data) return <QueryState query={query} label="platform totals" />;
  const { statuses, progress, students } = query.data,
    total = statuses.reduce((sum, row) => sum + row.value, 0);
  const value = (name: string) => statuses.find(row => row.name === name)?.value || 0;
  const pending = progress
    .filter(row => ["not_started", "in_progress"].includes(row.name))
    .reduce((sum, row) => sum + row.value, 0);
  const metrics = [
    ["All schools", total, "/master/schools"],
    ["Active plans", value("active"), "/master/schools?status=active"],
    ["Onboarding", pending, "/master/schools/onboarding"],
    ["Past due", value("past_due"), "/master/billing?status=past_due"],
  ] as const;
  return (
    <>
      <div className="gf-metrics">
        {metrics.map(([label, n, to]) => (
          <Link key={label} className="gf-stat" to={to}>
            {label}
            <b>{n.toLocaleString()}</b>
          </Link>
        ))}
      </div>
      {analytics ? (
        <>
          <div className="gf-cols">
            {(
              [
                ["Subscriptions", statuses],
                ["Onboarding", progress],
              ] as const
            ).map(([label, rows]) => (
              <section className="gf-card" key={label}>
                <h2>{label}</h2>
                {!rows.length ? (
                  <Empty title="No school records" />
                ) : (
                  rows.map(row => (
                    <div key={row.name}>
                      <div className="gf-between">
                        <span>{format(row.name)}</span>
                        <b>
                          {row.value} · {Math.round((row.value / Math.max(total, 1)) * 100)}%
                        </b>
                      </div>
                      <div className="gf-track">
                        <i style={{ width: (row.value / Math.max(total, 1)) * 100 + "%" }} />
                      </div>
                    </div>
                  ))
                )}
              </section>
            ))}
          </div>
          <p>
            {students.toLocaleString()} student records with a school ID. Percentages show the current share of all
            schools.
          </p>
        </>
      ) : (
        <div className="gf-row">
          <Link className="gf-more" to="/master/schools/at-risk">
            Review at-risk schools <ArrowUpRight size={16} />
          </Link>
          <Link className="gf-more" to="/master/support">
            Open account flags <ArrowUpRight size={16} />
          </Link>
        </div>
      )}
    </>
  );
}
function Usage() {
  const [offset, set] = useState(0);
  const query = trpc.masterDashboard.getUsage.useQuery({ offset, limit: per }, { retry: false });
  if (!query.data) return <QueryState query={query} label="credit balances" />;
  return (
    <section className="gf-card">
      <h2>{query.data.used.toLocaleString()} credits used</h2>
      <p>Across each school’s current credit period. Reset dates vary by account.</p>
      {!query.data.rows.length ? (
        <Empty title="No credit balances recorded" />
      ) : (
        <div className="gf-list">
          {query.data.rows.map(row => (
            <Link key={row.id} className="gf-line" to={"/master/schools/" + row.schoolId}>
              <div className="gf-flex">
                <b>
                  {row.name} <ArrowUpRight size={15} />
                </b>
                <span>
                  {row.used.toLocaleString()} used · {row.allowance.toLocaleString()} period allowance
                </span>
              </div>
              <small>Next reset {date(row.nextReset)}</small>
              <b>{row.balance.toLocaleString()} remaining</b>
            </Link>
          ))}
        </div>
      )}
      <Pager total={query.data.total} offset={offset} onChange={set} />
    </section>
  );
}
function Flags() {
  const [offset, set] = useState(0),
    [resolved, resolve] = useState(false);
  const query = trpc.masterDashboard.getFlags.useQuery({ offset, limit: per, resolved }, { retry: false });
  return (
    <section className="gf-card">
      <label>
        Review status
        <select
          value={resolved ? "resolved" : "open"}
          onChange={e => {
            resolve(e.target.value === "resolved");
            set(0);
          }}
        >
          <option value="open">Open</option>
          <option value="resolved">Resolved</option>
        </select>
      </label>
      {!query.data ? (
        <QueryState query={query} label="flags" />
      ) : (
        <>
          {!query.data.rows.length ? (
            <Empty title="No matching account flags" />
          ) : (
            <div className="gf-list">
              {query.data.rows.map(row => (
                <Link key={row.id} className="gf-line" to={"/master/schools/" + row.schoolId}>
                  <div className="gf-flex">
                    <b>
                      {row.name} <ArrowUpRight size={15} />
                    </b>
                    <span>{row.notes || "No notes"}</span>
                  </div>
                  <span className="gf-caption">{format(row.kind)}</span>
                  <small>{date(row.createdAt)}</small>
                </Link>
              ))}
            </div>
          )}
          <Pager total={query.data.total} offset={offset} onChange={set} />
        </>
      )}
    </section>
  );
}
function School() {
  const id = Number(useParams().id);
  const valid = Number.isSafeInteger(id) && id > 0;
  const query = trpc.masterDashboard.getSchoolDetails.useQuery({ schoolId: id }, { enabled: valid, retry: false });
  if (!valid || query.error?.data?.code === "NOT_FOUND")
    return <Empty title="School not found" to="/master/schools" label="All schools" />;
  if (!query.data) return <QueryState query={query} label="school details" />;
  const { school, billing, students, staff, members, flags, ai } = query.data;
  const details = [
    ["School ID", school.id],
    ["Location", [school.address, school.city, school.state].filter(Boolean).join(", ") || "—"],
    ["Time zone", school.timezone],
    ["Joined", date(school.joinedDate)],
    ["Last activity", date(school.lastActivity)],
    ["Onboarding", format(school.onboarding)],
    ["Student records", students],
    ["Active team members", staff],
  ];
  return (
    <>
      <Link to="/master/schools" className="gf-more">
        <ArrowLeft size={16} />
        All schools
      </Link>
      <div className="gf-cols">
        <section className="gf-card">
          <div className="gf-between">
            <h2>{school.name}</h2>
            <span className="gf-caption">{labels[school.status]}</span>
          </div>
          <dl className="pf-list">
            {details.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <div className="gf-stack">
          <section className="gf-card">
            <h2>{school.plan || "No plan recorded"}</h2>
            {billing ? (
              <p>
                {format(billing.status)} · {format(billing.cycle)} · Period ends {date(billing.end)}
              </p>
            ) : (
              <p>No billing cycle recorded.</p>
            )}
            {school.status === "trial" && <p>Trial ends {date(school.trialEndsAt)}</p>}
          </section>
          <section className="gf-card">
            <h2>AI credits</h2>
            <p>
              {ai
                ? ai.balance + " remaining · " + ai.used + " used · " + ai.allowance + " allowance"
                : "No credit balance recorded."}
            </p>
          </section>
          <section className="gf-card">
            <h2>Open account flags</h2>
            {!flags.length ? (
              <p>No open flags</p>
            ) : (
              flags.map(flag => (
                <div key={flag.id}>
                  <b>{format(flag.kind)}</b>
                  <p>{flag.notes}</p>
                </div>
              ))
            )}
          </section>
        </div>
      </div>
      <section className="gf-card">
        <h2>School access</h2>
        {!members.length ? (
          <p>No accounts linked</p>
        ) : (
          <div className="gf-list">
            {members.map(m => (
              <div key={m.id} className="gf-line">
                <div className="gf-flex">
                  <b>{m.name || "Unnamed user"}</b>
                  {m.email && <span>{m.email}</span>}
                </div>
                <span className="gf-caption">{format(m.role)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
function Preferences() {
  const { theme, setTheme } = useTheme();
  return (
    <section className="gf-card">
      <h2>Display on this device</h2>
      <label>
        Appearance
        <select value={theme} onChange={e => setTheme(e.target.value as typeof theme)}>
          <option value="light">Light</option>
          <option value="dark">Night</option>
          <option value="cinematic">Cinema</option>
        </select>
      </label>
      <p>This browser saves your appearance. Platform-wide configuration is not editable from this console.</p>
    </section>
  );
}
const pages = {
  dashboard: [
    "Platform overview",
    <>
      <Stats />
      <Directory recent />
    </>,
  ],
  analytics: ["School analytics", <Stats analytics />],
  schools: ["Schools", <Directory />],
  detail: ["School details", <School />],
  usage: ["AI credits", <Usage />],
  billing: ["Subscription review", <Directory billing />],
  support: ["Account flags", <Flags />],
  settings: ["Settings", <Preferences />],
} as const;
export function PlatformReview({ page }: { page: keyof typeof pages }) {
  const [title, body] = pages[page];
  const { search, pathname } = useLocation();
  return (
    <MasterDashboardLayout title={title}>
      <div key={pathname + search} className="gf-stack">
        {body}
      </div>
    </MasterDashboardLayout>
  );
}
