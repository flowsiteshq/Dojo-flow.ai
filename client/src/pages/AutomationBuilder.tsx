import { useState, type FormEvent } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { GrowthPage, QueryState } from "@/components/GrowthWorkspace";
import { trpc } from "@/lib/trpc";
type Step = { label: string; hours: number };
type Flow = { id: number; name: string; revision: number; active: number; steps: Step[] };
function RuleEditor({ record }: { record?: Flow }) {
  const [name, setName] = useState(record?.name || "New inquiry follow-up");
  const [active, setActive] = useState(!!record?.active);
  const [steps, setSteps] = useState<Step[]>(
    record?.steps || [
      { label: "Review inquiry and choose a contact method", hours: 0 },
      { label: "Check whether an intro class was arranged", hours: 24 },
    ]
  );
  const utils = trpc.useUtils(),
    nav = useNavigate();
  const overview = trpc.campaigns.overview.useQuery(),
    canManage = overview.data && ["owner", "admin"].includes(overview.data.role);
  const save = trpc.automation.save.useMutation({
    onSuccess: async () => {
      await utils.automation.invalidate();
      toast.success(active ? "Rule active for new leads" : "Rule saved as paused");
      nav("/automation");
    },
  });
  const sorted = steps.every((s, i) => !i || s.hours >= steps[i - 1].hours);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!sorted || !canManage || save.isPending) return;
    save.mutate({ id: record?.id, revision: record?.revision, name, active, steps });
  }
  const update = (index: number, fields: Partial<Step>) =>
    setSteps(list => list.map((s, i) => (i === index ? { ...s, ...fields } : s)));
  return (
    <div className="gf-cols">
      <form className="gf-card" onSubmit={submit}>
        <fieldset className="gf-stack" disabled={save.isPending || !canManage}>
          <label>
            Rule name
            <input value={name} onChange={e => setName(e.target.value)} maxLength={180} required />
          </label>
          <h2>When a new lead arrives</h2>
          <p>Each delay starts at the time of the inquiry. Set 0 hours for an immediate task.</p>
          {steps.map((step, i) => (
            <div className="gf-step" key={i}>
              <label>
                Task {i + 1}
                <input
                  required
                  maxLength={180}
                  value={step.label}
                  onChange={e => update(i, { label: e.target.value })}
                />
              </label>
              <label>
                Hours later
                <input
                  type="number"
                  min={0}
                  max={2160}
                  step={1}
                  required
                  value={Number.isNaN(step.hours) ? "" : step.hours}
                  onChange={e => update(i, { hours: e.target.valueAsNumber })}
                />
              </label>
              <button
                type="button"
                aria-label={"Remove task " + (i + 1)}
                disabled={steps.length === 1}
                className="gf-btn"
                onClick={() => setSteps(steps.filter((_, index) => index !== i))}
              >
                <Trash2 size={17} />
              </button>
            </div>
          ))}
          {!sorted && (
            <p role="alert" className="gf-error">
              Enter delays in increasing order.
            </p>
          )}
          {steps.length < 12 && (
            <button
              type="button"
              className="gf-btn"
              onClick={() =>
                setSteps([...steps, { label: "", hours: Math.min(2160, (steps.at(-1)?.hours || 0) + 24) }])
              }
            >
              <Plus size={16} />
              Add task
            </button>
          )}
          <label className="gf-check">
            <input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} />
            Activate for future inquiries
          </label>
          {canManage && (
            <button
              className="gf-btn gf-primary"
              disabled={!sorted || !name.trim() || steps.some(s => !s.label.trim())}
            >
              {save.isPending ? "Saving…" : active ? "Save active rule" : "Save paused rule"}
            </button>
          )}
        </fieldset>
        {save.error && (
          <p className="gf-error" role="alert">
            {save.error.message}
          </p>
        )}
        {overview.isError && <QueryState query={overview} label="permissions" />}
        {overview.data && !canManage && <p>Only school owners and administrators can change follow-up rules.</p>}
      </form>
      <section className="gf-card">
        <h2>Staff task preview</h2>
        <div className="gf-list">
          {steps.map((step, i) => (
            <div className="gf-line" key={i}>
              <span className="gf-caption">{step.hours ? step.hours + "h" : "Now"}</span>
              <span>{step.label || "Untitled task"}</span>
            </div>
          ))}
        </div>
        <p className="gf-note">
          This rule creates reminders, not automatic messages. Pausing stops future tasks without changing those already
          queued.
        </p>
      </section>
    </div>
  );
}
export default function AutomationBuilder() {
  const { id } = useParams(),
    query = trpc.automation.getById.useQuery(
      { id: Number(id) },
      { enabled: !!id && Number.isInteger(Number(id)) && Number(id) > 0, refetchOnWindowFocus: false }
    );
  return (
    <GrowthPage
      title={id ? "Edit follow-up" : "Create follow-up"}
      action={
        <Link className="gf-btn" to="/automation">
          All follow-ups
        </Link>
      }
    >
      {id && !query.data ? (
        <QueryState query={query} label="rule" />
      ) : (
        <RuleEditor key={id || "new"} record={query.data} />
      )}
    </GrowthPage>
  );
}
