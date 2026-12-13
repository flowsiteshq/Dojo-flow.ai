import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowUpRight,
  ArrowRight,
  BellRing,
  Check,
  ChartNoAxesCombined,
  Inbox,
  Megaphone,
  Settings2,
  RotateCcw,
} from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import "./GrowthWorkspace.css";

const sections = [
  ["/marketing", "Overview", ChartNoAxesCombined],
  ["/campaigns", "Campaigns", Megaphone],
  ["/automation", "Follow-ups", BellRing],
  ["/conversations", "Inbox", Inbox],
  ["/settings/communication", "Channels", Settings2],
] as const;
export function GrowthPage({ children, title, action }: { children: ReactNode; title: string; action?: ReactNode }) {
  const { theme } = useTheme(),
    { pathname } = useLocation();
  return (
    <section data-growth={theme} className="gf">
      <div className="gf-inner">
        <header className="gf-between">
          <h1>{title}</h1>
          {action}
        </header>
        <nav className="gf-nav" aria-label="Marketing workspace">
          {sections.map(([to, label, Icon]) => (
            <Link
              key={to}
              to={to}
              aria-current={
                pathname === to ||
                pathname.startsWith(to + "/") ||
                (pathname === "/settings/webhooks" && to === "/settings/communication")
                  ? "page"
                  : undefined
              }
            >
              <Icon size={17} />
              {label}
            </Link>
          ))}
        </nav>
        {children}
      </div>
    </section>
  );
}
export function QueryState({
  query,
  label = "data",
}: {
  query: { isLoading: boolean; isError: boolean; refetch: () => unknown };
  label?: string;
}) {
  if (query.isError)
    return (
      <div className="gf-blank" role="alert">
        <strong>Could not load {label}.</strong>
        <button type="button" className="gf-btn" onClick={() => query.refetch()}>
          <RotateCcw size={16} />
          Try again
        </button>
      </div>
    );
  return (
    <div className="gf-blank" role="status">
      {query.isLoading ? "Loading " + label + "…" : "No " + label + " found."}
    </div>
  );
}
export function Empty({ title, details, to, label }: { title: string; details?: string; to?: string; label?: string }) {
  return (
    <div className="gf-blank">
      <strong>{title}</strong>
      {details && <p>{details}</p>}
      {to && (
        <Link to={to} className="gf-btn">
          {label}
          <ArrowRight size={16} />
        </Link>
      )}
    </div>
  );
}
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard");
  } catch {
    toast.error("Copy unavailable. Select the text to copy it manually.");
  }
}
export function dateText(date: string | number) {
  const d = new Date(date);
  return Number.isNaN(d.getTime())
    ? "Date unavailable"
    : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
export function Queue({ summary = false }: { summary?: boolean }) {
  const query = trpc.automation.queue.useQuery(undefined, { refetchInterval: 60000 });
  const done = trpc.automation.complete.useMutation({
    onSuccess: () => {
      void query.refetch();
      toast.success("Task completed");
    },
    onError: e => toast.error(e.message),
  });
  const rows = query.data || [];
  return (
    <section className="gf-card">
      <div className="gf-between">
        <h2>Follow-up queue</h2>
        {summary && (
          <Link className="gf-more" to="/automation">
            View all <ArrowUpRight size={16} />
          </Link>
        )}
      </div>
      {!query.data ? (
        <QueryState query={query} label="tasks" />
      ) : !rows.length ? (
        <Empty
          title="No open tasks"
          details="Active rules create reminders for new inquiries."
          to={summary ? "/automation" : undefined}
          label="Manage follow-ups"
        />
      ) : (
        <>
          {rows.slice(0, summary ? 4 : 100).map(row => (
            <div key={row.id} className="gf-line">
              <Link className="gf-flex" to={"/leads?leadId=" + row.leadId}>
                <b>
                  {row.firstName} {row.lastName} <ArrowUpRight size={14} />
                </b>
                <span>{row.label}</span>
              </Link>
              <small className={row.due * 1000 < Date.now() ? "gf-late" : ""}>{dateText(row.due * 1000)}</small>
              <button
                type="button"
                className="gf-btn"
                disabled={done.isPending}
                aria-label={"Complete task: " + row.label + " for " + row.firstName}
                title="Complete task"
                onClick={() => done.mutate({ id: row.id })}
              >
                <Check size={17} />
              </button>
            </div>
          ))}
          {!summary && rows.length === 100 && (
            <small>Showing the earliest 100 tasks. Complete tasks to reveal later ones.</small>
          )}
        </>
      )}
    </section>
  );
}
