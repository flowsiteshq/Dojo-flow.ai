import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, Pencil, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { useTheme } from "@/contexts/ThemeContext";
import { trpc } from "@/lib/trpc";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ContactActions } from "./AcademyContact";
import {
  displayName,
  pipelineStages,
  stages,
  type Stage,
  type Lead,
} from "./leadPipelineModel";
import { studentDate } from "./studentRosterModel";
import KaiSalesCoach from "./KaiSalesCoach";

export function LeadEditor({
  lead,
  close,
  saved,
}: {
  lead?: Lead;
  close: () => void;
  saved: (id: number) => void;
}) {
  const { theme } = useTheme(),
    utils = trpc.useUtils();
  const sources = trpc.leadSources.list.useQuery();
  const programs = trpc.kai.programs.list.useQuery({});
  const [error, setError] = useState("");
  const create = trpc.leads.create.useMutation(),
    update = trpc.leads.update.useMutation();
  const busy = create.isPending || update.isPending;
  const sourceOptions =
    sources.data?.filter(s => s.isActive).map(s => s.name) ?? [];
  if (lead?.source && !sourceOptions.includes(lead.source))
    sourceOptions.push(lead.source);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget),
      read = (key: string) => String(values.get(key) || "").trim();
    const data = {
      firstName: read("firstName"),
      lastName: read("lastName"),
      email: read("email") || null,
      phone: read("phone") || null,
      source: read("source") || null,
      interestedProgram: read("program") || null,
      notes: read("notes") || null,
      nextFollowUpDate: read("date") || null,
    };
    if (!data.firstName || !data.lastName)
      return setError("Enter a first and last name.");
    if (!data.email && !data.phone && !lead)
      return setError("Enter a phone number or email to follow up.");
    try {
      let id = lead?.id;
      if (lead) await update.mutateAsync({ id: lead.id, ...data });
      else id = (await create.mutateAsync(data)).id;
      void utils.leads.invalidate();
      void utils.workspace.invalidate();
      toast.success(lead ? "Lead updated" : "Lead added");
      saved(id!);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save lead.");
    }
  }
  return (
    <Dialog
      open
      onOpenChange={o => {
        if (!o && !busy) close();
      }}
    >
      <DialogContent
        data-student-theme={theme}
        className="df-student-dialog ac-modal"
      >
        <DialogHeader>
          <DialogTitle>{lead ? "Edit lead" : "Add lead"}</DialogTitle>
          <DialogDescription>
            {lead
              ? displayName(lead)
              : "Add a contact to the first stage of your pipeline."}
          </DialogDescription>
        </DialogHeader>
        <form className="ac-form" onSubmit={submit}>
          <div className="ac-split">
            <label>
              First name
              <input
                required
                name="firstName"
                maxLength={100}
                defaultValue={lead?.first_name}
              />
            </label>
            <label>
              Last name
              <input
                required
                name="lastName"
                maxLength={100}
                defaultValue={lead?.last_name}
              />
            </label>
            <label>
              Phone
              <input
                type="tel"
                name="phone"
                maxLength={20}
                defaultValue={lead?.phone ?? ""}
              />
            </label>
            <label>
              Email
              <input
                type="email"
                name="email"
                maxLength={320}
                defaultValue={lead?.email ?? ""}
              />
            </label>
            <label>
              Interested in
              <input
                name="program"
                list="lead-programs"
                maxLength={100}
                defaultValue={lead?.interested_program ?? ""}
                placeholder="Choose or enter a program"
              />
            </label>
            <datalist id="lead-programs">
              {programs.data?.map(p => (
                <option key={p.id} value={p.name} />
              ))}
            </datalist>
            <label>
              Source
              <input
                name="source"
                list="lead-sources"
                maxLength={100}
                placeholder="Choose or enter a source"
                defaultValue={lead?.source ?? ""}
              />
            </label>
            <datalist id="lead-sources">
              {sourceOptions.map(s => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
          <label>
            Next follow-up
            <input
              type="date"
              name="date"
              defaultValue={lead?.next_follow_up ?? ""}
            />
          </label>
          <label>
            Notes
            <textarea
              name="notes"
              maxLength={15000}
              defaultValue={lead?.notes ?? ""}
              placeholder="Interest, goals or preferred contact times"
            />
          </label>
          {error && (
            <div className="ac-error" role="alert">
              {error}
            </div>
          )}
          <div className="ac-footer">
            <button
              type="button"
              disabled={busy}
              onClick={close}
              className="df-student-secondary"
            >
              Cancel
            </button>
            <button className="df-student-primary" disabled={busy}>
              {busy ? "Saving…" : lead ? "Save changes" : "Add lead"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function StageSelect({
  lead,
  change,
  busy,
}: {
  lead: Lead;
  change: (id: number, stage: Stage) => void;
  busy: boolean;
}) {
  return (
    <select
      className="ac-stage"
      disabled={busy}
      aria-label={"Stage for " + displayName(lead)}
      value={lead.status}
      onChange={e => change(lead.id, e.target.value as Stage)}
    >
      {stages.map(stage => (
        <option key={stage} value={stage}>
          {pipelineStages[stage]}
        </option>
      ))}
    </select>
  );
}

const activityKinds = {
  note: "Note",
  call: "Phone call",
  sms: "Text",
  email: "Email",
  meeting: "Meeting",
  task: "Task",
} as const;
function TrialAppointment({ lead }: { lead: Lead }) {
  const utils = trpc.useUtils();
  const [show, setShow] = useState(false),
    [date, setDate] = useState("");
  const [message, setMessage] = useState("");
  const refresh = () => {
    void utils.leads.invalidate();
    void utils.workspace.invalidate();
  };
  const save = trpc.leads.changeTrial.useMutation({
    onSuccess: (_, input) => {
      setShow(false);
      setDate("");
      setMessage("");
      refresh();
      toast.success(
        input.action === "schedule"
          ? "Trial appointment saved. No message sent."
          : "Trial cancelled. No message sent."
      );
    },
    onError: err => {
      setMessage(err.message);
      refresh();
    },
  });
  if (!lead.trial && lead.status === "enrolled") return null;
  return (
    <div className="ac-stack ac-record">
      <div className="ac-wrap ac-between">
        <div>
          <b>Trial appointment</b>
          {lead.trial && (
            <small>
              {new Date(lead.trial.startsAt).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </small>
          )}
        </div>
        <button
          className="df-student-secondary"
          type="button"
          disabled={save.isPending}
          onClick={() => {
            setShow(!show);
            setMessage("");
          }}
        >
          {show ? "Close" : lead.trial ? "Cancel trial" : "Schedule trial"}
        </button>
      </div>
      {show && (
        <form
          className="ac-form"
          onSubmit={event => {
            event.preventDefault();
            if (save.isPending) return;
            if (lead.trial) {
              save.mutate({
                action: "cancel",
                leadId: lead.id,
                appointmentId: lead.trial.id,
              });
              return;
            }
            const when = new Date(date);
            if (
              !Number.isFinite(when.getTime()) ||
              when.getTime() <= Date.now()
            )
              return setMessage("Choose a future date and time.");
            const local = new Date(
              when.getTime() - when.getTimezoneOffset() * 60000
            )
              .toISOString()
              .slice(0, 16);
            if (local !== date)
              return setMessage("This time is unavailable in your time zone.");
            save.mutate({
              action: "schedule",
              leadId: lead.id,
              startsAt: when.toISOString(),
            });
          }}
        >
          {!lead.trial && (
            <label>
              Trial date and time ·{" "}
              {Intl.DateTimeFormat().resolvedOptions().timeZone}
              <input
                type="datetime-local"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
              />
            </label>
          )}
          <p>
            {lead.trial
              ? "Cancel this staff appointment? No message will be sent."
              : "Moves this lead to Intro scheduled. This internal appointment does not reserve a class seat or notify the lead."}
          </p>
          <button className="df-student-primary" disabled={save.isPending}>
            {save.isPending
              ? "Saving…"
              : lead.trial
                ? "Confirm cancellation"
                : "Save appointment"}
          </button>
        </form>
      )}
      {message && (
        <div role="alert" className="ac-error">
          {message}
        </div>
      )}
    </div>
  );
}

export default function LeadDrawer({
  trialError,
  trialLoading,
  lead,
  close,
  edit,
  change,
  busy,
}: {
  lead: Lead;
  close: () => void;
  trialError: boolean;
  trialLoading: boolean;
  edit: () => void;
  change: (id: number, stage: Stage) => void;
  busy: boolean;
}) {
  const { theme } = useTheme(),
    utils = trpc.useUtils();
  const [coach, setCoach] = useState(false),
    [confirm, setConfirm] = useState(false);
  const [kind, setKind] = useState<keyof typeof activityKinds>("note"),
    [text, setText] = useState("");
  const history = trpc.leads.getActivities.useQuery({
    leadId: lead.id,
    limit: 100,
  });
  const add = trpc.leads.addActivity.useMutation({
    onSuccess: () => {
      setText("");
      void utils.leads.invalidate();
      void utils.workspace.invalidate();
      toast.success("Activity logged");
    },
    onError: e => toast.error(e.message),
  });
  const remove = trpc.leads.delete.useMutation({
    onSuccess: () => {
      void utils.leads.invalidate();
      void utils.workspace.invalidate();
      toast.success("Lead removed");
      close();
    },
    onError: e => toast.error(e.message),
  });
  return (
    <Dialog
      open
      onOpenChange={o => {
        if (!o) close();
      }}
    >
      <DialogContent
        data-student-theme={theme}
        className="df-student-dialog ac-modal"
      >
        <DialogHeader>
          <DialogTitle>{displayName(lead)}</DialogTitle>
          <DialogDescription>
            {[
              lead.source,
              lead.interested_program,
              "Added " + studentDate(lead.created_at),
            ]
              .filter(Boolean)
              .join(" · ")}
          </DialogDescription>
        </DialogHeader>
        <div className="ac-row ac-between">
          <StageSelect lead={lead} change={change} busy={busy} />
          <button className="df-student-secondary" onClick={edit}>
            <Pencil size={15} />
            Edit
          </button>
        </div>
        <div className="ac-stack">
          <small className="ac-muted break-all">
            {[lead.phone, lead.email].filter(Boolean).join(" · ") ||
              "No contact details"}
          </small>
          <ContactActions phone={lead.phone} email={lead.email} />
          {lead.message && (
            <div className="ac-record">
              <small>Inquiry</small>
              {lead.message}
            </div>
          )}
          {lead.notes && (
            <div className="ac-record whitespace-pre-wrap">{lead.notes}</div>
          )}
          <div className="ac-wrap ac-between">
            <button
              type="button"
              className="df-student-secondary"
              onClick={edit}
            >
              <CalendarCheck size={15} />
              {lead.next_follow_up
                ? "Follow-up · " +
                  studentDate(lead.next_follow_up + "T12:00:00")
                : "Set follow-up"}
            </button>
            {lead.status !== "enrolled" && (
              <Link
                className="df-student-secondary"
                to={"/students?action=add&leadId=" + lead.id}
              >
                <UserPlus size={15} />
                Create student
              </Link>
            )}
          </div>
        </div>
        {trialError ? (
          <div role="alert" className="ac-error">
            Trials unavailable.{" "}
            <button
              className="ac-link"
              onClick={() => void utils.leads.trialAppointments.invalidate()}
            >
              Retry
            </button>
          </div>
        ) : trialLoading ? (
          <p>Loading trial appointments…</p>
        ) : (
          <TrialAppointment lead={lead} key={lead.id} />
        )}
        <div className="ac-segment">
          <button aria-pressed={!coach} onClick={() => setCoach(false)}>
            Activity
          </button>
          <button aria-pressed={coach} onClick={() => setCoach(true)}>
            Kai scripts
          </button>
        </div>
        {coach ? (
          <div className="ac-scripts">
            <p>Review and personalize these templates before sharing.</p>
            <KaiSalesCoach
              leadFirstName={lead.first_name}
              leadLastName={lead.last_name}
              currentStage={
                lead.status === "contact_made" ? "contacted" : lead.status
              }
            />
          </div>
        ) : (
          <>
            <form
              className="ac-form"
              onSubmit={e => {
                e.preventDefault();
                if (text.trim() && !add.isPending)
                  add.mutate({
                    leadId: lead.id,
                    type: kind,
                    title: activityKinds[kind],
                    content: text.trim(),
                  });
              }}
            >
              <label>
                Log activity
                <textarea
                  maxLength={15000}
                  required
                  value={text}
                  onChange={e => setText(e.target.value)}
                  placeholder="Record what happened. No message will be sent."
                />
              </label>
              <div className="ac-row">
                <select
                  aria-label="Activity type"
                  value={kind}
                  onChange={e => setKind(e.target.value as typeof kind)}
                >
                  {Object.entries(activityKinds).map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
                <button
                  className="df-student-primary"
                  style={{ flex: "none" }}
                  disabled={add.isPending || !text.trim()}
                >
                  {add.isPending ? "Saving…" : "Log activity"}
                </button>
              </div>
            </form>
            {history.isError ? (
              <button
                className="df-student-secondary"
                onClick={() => void history.refetch()}
              >
                Retry loading activity
              </button>
            ) : history.isLoading ? (
              <p>Loading activities…</p>
            ) : !history.data?.length ? (
              <p>No logged activity.</p>
            ) : (
              <div className="ac-stack ac-modal-list">
                {history.data.map(activity => (
                  <div key={activity.id} className="ac-record">
                    <small>
                      {activity.createdByName} ·{" "}
                      {studentDate(activity.createdAt)}
                    </small>
                    <b>{activity.title || activity.type}</b>
                    <div className="whitespace-pre-wrap">
                      {activity.content &&
                      [
                        "Trial appointment",
                        "Cancelled trial appointment",
                        "Trial cancelled",
                      ].includes(activity.title ?? "")
                        ? new Date(activity.content).toLocaleString()
                        : activity.content}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        {confirm ? (
          <div className="ac-footer">
            <p>
              Delete this lead and their entire activity history? This cannot be
              undone.
            </p>
            <button
              className="df-student-secondary"
              onClick={() => setConfirm(false)}
            >
              Cancel
            </button>
            <button
              className="df-student-primary"
              disabled={remove.isPending}
              onClick={() => remove.mutate({ id: lead.id })}
            >
              Delete permanently
            </button>
          </div>
        ) : (
          <div className="ac-footer">
            <button className="ac-link" onClick={() => setConfirm(true)}>
              Delete lead
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
