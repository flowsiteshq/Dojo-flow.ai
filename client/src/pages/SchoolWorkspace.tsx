import type { ReactNode } from "react";
import { AlertCircle, Loader2, RotateCw, Search, X } from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import "./SchoolWorkspace.css";

export function SchoolWorkspace({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { theme } = useTheme();
  return (
    <section data-school-theme={theme} className="school-space">
      <div className="school-bounds">
        <header className="school-head">
          <div>
            <h1>{title}</h1>
            {description && <p>{description}</p>}
          </div>
          {actions && <div className="school-actions">{actions}</div>}
        </header>
        {children}
      </div>
    </section>
  );
}
export function QueryState({
  loading,
  error,
  retry,
  empty,
  message,
  action,
  children,
}: {
  loading?: boolean;
  error?: boolean;
  retry?: () => void;
  empty?: boolean;
  message?: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  if (error)
    return (
      <div className="school-state" role="alert">
        <AlertCircle size={25} />
        <strong>Couldn’t load these records</strong>
        {retry && (
          <button className="school-btn" type="button" onClick={retry}>
            <RotateCw size={16} />
            Retry
          </button>
        )}
      </div>
    );
  if (loading)
    return (
      <div className="school-state" role="status">
        <Loader2 className="animate-spin" size={22} />
        Loading records…
      </div>
    );
  if (empty)
    return (
      <div className="school-state">
        <strong>{message || "No matches"}</strong>
        {action}
      </div>
    );
  return <>{children}</>;
}
export function WorkspaceSearch({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div className="school-search">
      <Search size={17} />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={e => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}
