import { useState, type FormEvent } from "react";
import {
  Archive,
  CalendarDays,
  Copy,
  Pencil,
  Plus,
  RotateCcw,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  Dialog,
  DialogHeader,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { trpc } from "@/lib/trpc";
import { useTheme } from "@/contexts/ThemeContext";
import {
  SchoolWorkspace,
  QueryState,
  WorkspaceSearch,
} from "./SchoolWorkspace";

const types = {
  membership: "Membership",
  class_pack: "Class pack",
  drop_in: "Drop-in",
  private: "Private lessons",
};
const billing = {
  monthly: "Monthly",
  weekly: "Weekly",
  per_session: "Per session",
  one_time: "One time",
};
const blank = {
  name: "",
  type: "membership" as keyof typeof types,
  ageRange: "",
  billing: "monthly" as keyof typeof billing,
  price: "",
  contractLength: "month-to-month",
  maxSize: "20",
  description: "",
  isCoreProgram: false,
  showOnKiosk: true,
  allowAutopilot: false,
};
const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const toggles = {
  isCoreProgram: "Core program",
  showOnKiosk: "Show on kiosk",
  allowAutopilot: "Allow autopilot",
};

export default function Programs() {
  const { theme } = useTheme(),
    utils = trpc.useUtils();
  const api = trpc.kai.programs;
  const query = api.list.useQuery({ includeArchived: true }),
    access = api.access.useQuery();
  const programs = query.data ?? [];
  type Program = (typeof programs)[number];
  const create = api.create.useMutation(),
    update = api.update.useMutation(),
    archive = api.delete.useMutation();
  const busy = create.isPending || update.isPending || archive.isPending;
  const [q, setQ] = useState(""),
    [type, setType] = useState(""),
    [archived, setArchived] = useState(false);
  const [mode, setMode] = useState<
    "create" | "edit" | "archive" | "restore" | null
  >(null);
  const [selected, setSelected] = useState<number>(),
    [form, setForm] = useState(blank),
    [error, setError] = useState("");
  const edit = mode === "edit" || mode === "create";
  const shown = programs.filter(
    p =>
      Boolean(p.isActive) !== archived &&
      (!type || type === p.type) &&
      [p.name, p.ageRange, p.description]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase())
  );
  const active = programs.filter(p => p.isActive).length;
  const open = (next: NonNullable<typeof mode>, p?: Program) => {
    const duplicate = p && next === "create";
    setSelected(p?.id);
    setMode(next);
    setError("");
    setForm(
      p
        ? {
            name: duplicate ? p.name + " (copy)" : p.name,
            ageRange: p.ageRange ?? "",
            type: p.type,
            billing: p.billing ?? "monthly",
            price: p.price == null ? "" : (p.price / 100).toFixed(2),
            contractLength: p.contractLength ?? "",
            maxSize: String(p.maxSize ?? 20),
            description: p.description ?? "",
            isCoreProgram: !!p.isCoreProgram,
            showOnKiosk: duplicate ? false : !!p.showOnKiosk,
            allowAutopilot: duplicate ? false : !!p.allowAutopilot,
          }
        : blank
    );
  };
  const change = (key: keyof typeof blank, value: string | boolean) => {
    setForm(prev => ({ ...prev, [key]: value }));
    setError("");
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!mode || busy || !access.data) return;
    if (edit && !form.name.trim()) {
      setError("Enter a program name.");
      return;
    }
    try {
      const values = {
        ...form,
        name: form.name.trim(),
        price: form.price === "" ? null : Math.round(Number(form.price) * 100),
        maxSize: Number(form.maxSize),
      };
      if (mode === "create") await create.mutateAsync(values);
      else if (selected) {
        if (mode === "edit")
          await update.mutateAsync({ ...values, id: selected });
        else if (mode === "restore")
          await update.mutateAsync({ id: selected, isActive: true });
        else await archive.mutateAsync({ id: selected });
      }
      toast.success(
        mode === "archive"
          ? "Program archived"
          : mode === "restore"
            ? "Program restored"
            : "Program saved"
      );
      void utils.kai.programs.list.invalidate();
      setMode(null);
      setType("");
      setQ("");
      setArchived(false);
    } catch {
      setError(
        "Could not save this change. Check your permissions and try again."
      );
    }
  };
  return (
    <SchoolWorkspace
      title="Programs"
      description="Memberships, class packs and private lessons."
      actions={
        <>
          <Link className="school-btn" to="/classes">
            <CalendarDays size={16} />
            Schedule
          </Link>
          {access.data && (
            <button
              className="school-btn primary"
              onClick={() => open("create")}
            >
              <Plus size={16} />
              Add program
            </button>
          )}
        </>
      }
    >
      <QueryState
        loading={query.isLoading || access.isLoading}
        error={query.isError || access.isError}
        retry={() => {
          void query.refetch();
          void access.refetch();
        }}
      >
        <div className="school-toolbar">
          <div className="school-tabs" aria-label="Program status" role="group">
            <button aria-pressed={!archived} onClick={() => setArchived(false)}>
              Active {active}
            </button>
            <button aria-pressed={archived} onClick={() => setArchived(true)}>
              Archived {programs.length - active}
            </button>
          </div>
          <WorkspaceSearch value={q} onChange={setQ} label="Search programs" />
          <select
            className="school-control"
            value={type}
            aria-label="Program type"
            onChange={e => setType(e.target.value)}
          >
            <option value="">All types</option>
            {Object.entries(types).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <QueryState
          empty={!shown.length}
          message={
            q || type
              ? "No matching programs"
              : archived
                ? "No archived programs"
                : "No active programs"
          }
          action={
            q || type ? (
              <button
                className="school-btn"
                onClick={() => {
                  setQ("");
                  setType("");
                }}
              >
                Clear filters
              </button>
            ) : archived ? (
              <button className="school-btn" onClick={() => setArchived(false)}>
                Show active programs
              </button>
            ) : access.data ? (
              <button className="school-btn" onClick={() => open("create")}>
                Create a program
              </button>
            ) : (
              <p className="school-muted">
                A school administrator can add programs.
              </p>
            )
          }
        >
          <div className="school-grid">
            {shown.map(p => (
              <article key={p.id} className="school-panel">
                <div className="school-chips">
                  <span className="school-pill active">{types[p.type]}</span>
                  {!!p.isCoreProgram && (
                    <span className="school-pill">Core</span>
                  )}
                  {!archived && !!p.showOnKiosk && (
                    <span className="school-pill">Kiosk</span>
                  )}
                </div>
                <div>
                  <h2>{p.name}</h2>
                  {p.description && (
                    <p className="school-muted">{p.description}</p>
                  )}
                </div>
                <div>
                  <strong style={{ fontSize: 23, letterSpacing: "-.035em" }}>
                    {p.price == null
                      ? "Price not set"
                      : money.format(p.price / 100)}
                  </strong>
                  {p.billing && (
                    <span className="school-muted">
                      {" "}
                      · {billing[p.billing]}
                    </span>
                  )}
                  {p.contractLength && (
                    <p className="school-muted">{p.contractLength}</p>
                  )}
                </div>
                <div className="school-contact">
                  <Users size={16} />
                  {p.maxSize ? "Up to " + p.maxSize : "No capacity set"}
                  {p.ageRange ? " · " + p.ageRange : ""}
                </div>
                {access.data && (
                  <div className="school-foot">
                    <button
                      className="school-btn"
                      onClick={() => open(archived ? "restore" : "edit", p)}
                    >
                      {archived ? (
                        <>
                          <RotateCcw size={15} />
                          Restore
                        </>
                      ) : (
                        <>
                          <Pencil size={15} />
                          Edit
                        </>
                      )}
                    </button>
                    <div className="school-line">
                      <button
                        title="Duplicate"
                        aria-label={"Duplicate " + p.name}
                        className="school-icon"
                        onClick={() => open("create", p)}
                      >
                        <Copy size={16} />
                      </button>
                      {!archived && (
                        <button
                          className="school-icon"
                          aria-label={"Archive " + p.name}
                          title="Archive"
                          onClick={() => open("archive", p)}
                        >
                          <Archive size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
        </QueryState>
      </QueryState>
      <Dialog
        open={!!mode}
        onOpenChange={v => {
          if (!v && !busy) setMode(null);
        }}
      >
        <DialogContent
          className="school-dialog sm:max-w-[580px]"
          data-school-theme={theme}
        >
          <DialogHeader>
            <DialogTitle>
              {mode === "create"
                ? selected
                  ? "Duplicate program"
                  : "Add program"
                : mode === "edit"
                  ? "Edit program"
                  : (mode === "restore" ? "Restore " : "Archive ") +
                    form.name +
                    "?"}
            </DialogTitle>
            <DialogDescription>
              {edit
                ? "Set the offer and its visibility. Saving does not charge students."
                : mode === "restore"
                  ? "Return this program to the active list with its saved visibility settings."
                  : "Remove it from the active list. Existing enrollments and billing are unchanged."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save}>
            {edit && (
              <>
                <label>
                  Name
                  <input
                    value={form.name}
                    maxLength={255}
                    required
                    onChange={e => change("name", e.target.value)}
                  />
                </label>
                <div className="school-form-grid">
                  <label>
                    Type
                    <select
                      value={form.type}
                      onChange={e => change("type", e.target.value)}
                    >
                      {Object.entries(types).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Age range
                    <input
                      placeholder="All ages"
                      maxLength={100}
                      value={form.ageRange}
                      onChange={e => change("ageRange", e.target.value)}
                    />
                  </label>
                  <label>
                    Price (USD)
                    <input
                      type="number"
                      min={0}
                      max="21474836.47"
                      step=".01"
                      placeholder="Not set"
                      value={form.price}
                      onChange={e => change("price", e.target.value)}
                    />
                  </label>
                  <label>
                    Billing
                    <select
                      value={form.billing}
                      onChange={e => change("billing", e.target.value)}
                    >
                      {Object.entries(billing).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Contract length
                    <input
                      list="program-terms"
                      maxLength={50}
                      value={form.contractLength}
                      onChange={e => change("contractLength", e.target.value)}
                    />
                    <datalist id="program-terms">
                      {[
                        "month-to-month",
                        "3 months",
                        "6 months",
                        "12 months",
                      ].map(t => (
                        <option key={t}>{t}</option>
                      ))}
                    </datalist>
                  </label>
                  <label>
                    Maximum students
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      required
                      value={form.maxSize}
                      onChange={e => change("maxSize", e.target.value)}
                    />
                  </label>
                </div>
                <label>
                  Description
                  <textarea
                    value={form.description}
                    maxLength={4000}
                    rows={2}
                    onChange={e => change("description", e.target.value)}
                  />
                </label>
                <div className="school-actions">
                  {(Object.keys(toggles) as Array<keyof typeof toggles>).map(
                    k => (
                      <label key={k} className="school-check">
                        <input
                          type="checkbox"
                          checked={form[k]}
                          onChange={e => change(k, e.target.checked)}
                        />
                        {toggles[k]}
                      </label>
                    )
                  )}
                </div>
              </>
            )}
            {error && (
              <p className="school-error" role="alert">
                {error}
              </p>
            )}
            <div className="school-line">
              <button
                className="school-btn"
                type="button"
                disabled={busy}
                onClick={() => setMode(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="school-btn primary"
                disabled={busy}
              >
                {busy
                  ? "Saving…"
                  : edit
                    ? "Save program"
                    : mode === "restore"
                      ? "Restore"
                      : "Archive"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </SchoolWorkspace>
  );
}
