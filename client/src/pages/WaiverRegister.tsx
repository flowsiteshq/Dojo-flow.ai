import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Settings2,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useTheme } from "@/contexts/ThemeContext";
import {
  Dialog,
  DialogHeader,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { QueryState, WorkspaceSearch } from "./SchoolWorkspace";

function FormLink() {
  const { theme } = useTheme();
  const config = trpc.waiver.form.useQuery(),
    save = trpc.waiver.saveForm.useMutation();
  const [edit, setEdit] = useState(false),
    [error, setError] = useState("");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (save.isPending) return;
    const url = String(new FormData(e.currentTarget).get("url") || "").trim();
    try {
      await save.mutateAsync({ url: url || null, reviewed: true });
      setEdit(false);
      await config.refetch();
      toast.success(
        url ? "School form link saved" : "School form link removed"
      );
    } catch {
      setError(
        "Could not save. Check the public HTTPS address and your school permissions."
      );
    }
  };
  if (config.isError)
    return (
      <button className="school-btn" onClick={() => void config.refetch()}>
        Retry form link
      </button>
    );
  const url = config.data?.url;
  return (
    <>
      {url && (
        <a
          className="school-btn"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open form · {new URL(url).hostname}
          <ArrowUpRight size={15} />
        </a>
      )}
      {config.data?.canManage && (
        <button
          className="school-btn"
          onClick={() => {
            setError("");
            setEdit(true);
          }}
        >
          <Settings2 size={15} />
          {url ? "Edit link" : "Set form link"}
        </button>
      )}
      <Dialog
        open={edit}
        onOpenChange={v => {
          if (!save.isPending) setEdit(v);
        }}
      >
        <DialogContent className="school-dialog" data-school-theme={theme}>
          <DialogHeader>
            <DialogTitle>School waiver form</DialogTitle>
            <DialogDescription>
              Staff can open this external form from Operations. The link does
              not send student data or sync signatures.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit}>
            <label>
              Public HTTPS address
              <input
                name="url"
                type="url"
                maxLength={500}
                required={!url}
                defaultValue={url || ""}
                placeholder="https://forms.example.com/school"
              />
            </label>
            <p className="school-muted">
              Use a general link without query parameters or personal tokens.
              {url ? " Clear the address to remove it." : ""}
            </p>
            <label className="school-check">
              <input type="checkbox" required />I reviewed and approve this
              change for my school.
            </label>
            {error && (
              <p className="school-error" role="alert">
                {error}
              </p>
            )}
            <div className="school-line">
              <button
                type="button"
                disabled={save.isPending}
                onClick={() => setEdit(false)}
                className="school-btn"
              >
                Cancel
              </button>
              <button className="school-btn primary" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Save change"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function RecordDetail({ id }: { id: number }) {
  const query = trpc.waiver.getWaiverStatus.useQuery({ studentId: id });
  const row = query.data?.waiver;
  return (
    <QueryState
      loading={query.isLoading}
      error={query.isError}
      retry={() => void query.refetch()}
      empty={!row}
      message="No record found"
    >
      {row && (
        <p className="school-muted" style={{ marginTop: 8 }}>
          Latest record #{row.id} ·{" "}
          {row.signerType === "guardian" ? "Guardian" : "Student"} ·{" "}
          {row.signedAt.slice(0, 10)}
        </p>
      )}
    </QueryState>
  );
}

export default function WaiverRegister() {
  const query = trpc.waiver.register.useQuery();
  const [status, setStatus] = useState("Active"),
    [filter, setFilter] = useState("All"),
    [q, setQ] = useState(""),
    [page, setPage] = useState(0),
    [open, setOpen] = useState<number | null>(null);
  const rows = (query.data || []).filter(
    s =>
      (status === "All" || s.status === status) &&
      [s.first, s.last, s.program]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase())
  );
  const missing = rows.filter(s => !s.records).length;
  const counts = {
    All: rows.length,
    "No record": missing,
    "On file": rows.length - missing,
  };
  const shown = rows.filter(
    s => filter === "All" || (filter === "No record" ? !s.records : !!s.records)
  );
  const pages = Math.ceil(shown.length / 12),
    current = Math.min(page, Math.max(0, pages - 1));
  const reset = () => {
    setFilter("All");
    setPage(0);
    setStatus("All");
    setQ("");
  };
  return (
    <article className="school-panel">
      <div className="school-row">
        <div>
          <h2>Waiver register</h2>
          <p className="school-muted">
            Existing records only. “On file” does not verify current program
            coverage.
          </p>
        </div>
        <div className="school-line">
          <button
            className="school-icon"
            title="Refresh"
            aria-label="Refresh waivers"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            <RotateCw size={16} />
          </button>
          <FormLink />
        </div>
      </div>
      <QueryState
        loading={query.isLoading}
        error={query.isError}
        retry={() => void query.refetch()}
      >
        <div className="school-toolbar">
          <WorkspaceSearch
            label="Find a student or program"
            value={q}
            onChange={v => {
              setPage(0);
              setQ(v);
            }}
          />
          <select
            className="school-control"
            aria-label="Student status"
            value={status}
            onChange={e => {
              setStatus(e.target.value);
              setPage(0);
            }}
          >
            {["Active", "On Hold", "Inactive", "All"].map(k => (
              <option key={k} value={k}>
                {k === "All" ? "All students" : k}
              </option>
            ))}
          </select>
        </div>
        <div className="school-line" role="group" aria-label="Waiver status">
          {Object.entries(counts).map(([key, n]) => (
            <button
              key={key}
              className={"school-btn" + (filter === key ? " primary" : "")}
              aria-pressed={filter === key}
              onClick={() => {
                setPage(0);
                setFilter(key);
              }}
            >
              {key} · {n}
            </button>
          ))}
        </div>
        <QueryState
          empty={!shown.length}
          message={
            rows.length && filter === "No record"
              ? "All matching students have a record"
              : "No matching students"
          }
          action={
            <button className="school-btn" onClick={reset}>
              Show full roster
            </button>
          }
        >
          <div className="school-list">
            {shown.slice(current * 12, current * 12 + 12).map(r => (
              <div className="school-row" key={r.id}>
                <div>
                  <h3>
                    {r.first} {r.last}
                  </h3>
                  <span className="school-muted">
                    {r.status} · {r.program || "No program"}
                  </span>
                  {open === r.id && <RecordDetail id={r.id} />}
                </div>
                <div className="school-line">
                  {r.records ? (
                    <button
                      className="school-btn"
                      aria-expanded={open === r.id}
                      onClick={() => setOpen(open === r.id ? null : r.id)}
                    >
                      {r.records} on file · {r.latest?.slice(0, 10)}
                    </button>
                  ) : (
                    <span className="school-pill active">No record</span>
                  )}
                  <Link className="school-btn" to={"/students/" + r.id}>
                    Profile <ArrowUpRight size={15} />
                  </Link>
                </div>
              </div>
            ))}
          </div>
          {pages > 1 && (
            <div className="school-foot">
              <span>
                {current + 1} / {pages}
              </span>
              <div className="school-line">
                <button
                  className="school-icon"
                  disabled={!current}
                  aria-label="Previous page"
                  onClick={() => setPage(current - 1)}
                >
                  <ChevronLeft size={17} />
                </button>
                <button
                  className="school-icon"
                  disabled={current + 1 >= pages}
                  aria-label="Next page"
                  onClick={() => setPage(current + 1)}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            </div>
          )}
        </QueryState>
      </QueryState>
    </article>
  );
}
