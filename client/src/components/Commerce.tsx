import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import "./Commerce.css";

export function Desk({
  title,
  note,
  children,
  back,
  brand = "DojoFlow",
}: {
  title: string;
  note?: string;
  children: ReactNode;
  back?: string;
  brand?: string;
}) {
  const { theme } = useTheme();
  return (
    <main className="df-commerce desk" data-df={theme}>
      <section className="dc-panel desk-card">
        <div className="dc-brand">
          <img src="/favicon-192.png" alt="" width="32" height="32" />
          {brand}
        </div>
        <h1>{title}</h1>
        {note && <p>{note}</p>}
        {children}
        {back && (
          <Link className="dc-link" to={back}>
            ← Back to kiosk
          </Link>
        )}
      </section>
    </main>
  );
}

export function Ledger({
  title,
  note,
  children,
  action,
}: {
  title: string;
  note: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  const { theme } = useTheme();
  return (
    <div className="df-commerce ledger" data-df={theme}>
      <header className="dc-row">
        <div>
          <h1>{title}</h1>
          <p>{note}</p>
        </div>
        {action}
      </header>
      <nav aria-label="Billing" className="dc-nav">
        {[
          ["/billing", "Activity"],
          ["/billing/structure", "Program pricing"],
          ["/billing/applications", "Processing"],
          ["/subscription", "Subscription"],
          ["/billing/credits", "Credit history"],
        ].map(([path, label]) => (
          <NavLink key={path} end to={path}>
            {label}
          </NavLink>
        ))}
      </nav>
      {children}
    </div>
  );
}

export function Waiting({ text = "Loading…" }: { text?: string }) {
  return (
    <div className="dc-state" role="status">
      <LoaderCircle className="animate-spin" size={20} />
      {text}
    </div>
  );
}

export function Problem({
  text,
  onRetry,
}: {
  text: string;
  onRetry?: () => void;
}) {
  return (
    <div className="dc-state" role="alert">
      <CircleAlert size={19} />
      {text}
      {onRetry && (
        <button type="button" className="dc-btn" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
