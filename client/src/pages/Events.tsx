import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { CalendarPlus, Clock, MapPin, Pencil, Plus, Users } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useTheme } from "@/contexts/ThemeContext";
import {
  Dialog,
  DialogHeader,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  SchoolWorkspace,
  QueryState,
  WorkspaceSearch,
} from "./SchoolWorkspace";
import { toast } from "sonner";

const key = (value: Date | string | null) =>
  value && Number.isFinite(new Date(value).getTime())
    ? new Date(value).toISOString().slice(0, 10)
    : "";
const icsText = (value: string) =>
  value
    .replace(/\\/g, "\\\\")
    .replace(/[\r\n]+/g, "\\n")
    .replace(/[;,]/g, v => "\\" + v);
const today = () => {
  const d = new Date();
  return key(new Date(d.getTime() - d.getTimezoneOffset() * 60000));
};
function calendar(
  event: {
    name: string;
    startTime: string | null;
    endTime: string | null;
    room: string | null;
    id: number;
  },
  date: string
) {
  if (!date || !event.startTime || !event.endTime) return;
  const stamp = (time: string) =>
    date.replaceAll("-", "") + "T" + time.slice(0, 5).replace(":", "") + "00";
  const content = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DojoFlow//School events//EN",
    "BEGIN:VEVENT",
    "UID:class-" + event.id + "@" + window.location.hostname,
    "DTSTAMP:" +
      new Date().toISOString().replace(/[-:]/g, "").split(".")[0] +
      "Z",
    "SUMMARY:" + icsText(event.name),
    "LOCATION:" + icsText(event.room || ""),
    "DTSTART:" + stamp(event.startTime),
    "DTEND:" + stamp(event.endTime),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/calendar;charset=utf-8" })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "dojo-event-" + date + ".ics";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Events() {
  const auth = trpc.auth.me.useQuery(),
    { theme } = useTheme(),
    utils = trpc.useUtils();
  const query = trpc.classes.getAll.useQuery(undefined, {
    enabled: !!auth.data,
  });
  const create = trpc.classes.create.useMutation(),
    update = trpc.classes.update.useMutation();
  const canAdd =
    auth.data?.organizationRole && auth.data.organizationRole !== "read_only";
  const [view, setView] = useState("Upcoming"),
    [q, setQ] = useState(""),
    [edit, setEdit] = useState<number | null>(null),
    [error, setError] = useState("");
  const day = today(),
    busy = create.isPending || update.isPending;
  const rows = (query.data ?? [])
    .filter(e => e.recurringPattern === "one_time")
    .map(e => ({ ...e, date: key(e.startDate) }));
  const selected = rows.find(e => e.id === edit);
  const shown = rows
    .filter(
      r =>
        (r.date ? (r.date < day ? "Past" : "Upcoming") : "Undated") === view &&
        [r.name, r.room, r.instructor, r.program]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase())
    )
    .sort(
      (a, b) =>
        (view === "Past" ? -1 : 1) *
        (a.date + (a.startTime || "")).localeCompare(
          b.date + (b.startTime || "")
        )
    );
  const open = (id: number) => {
    setError("");
    setEdit(id);
  };
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget),
      read = (k: string) => String(form.get(k) || "").trim();
    const date = read("date"),
      startTime = read("start"),
      endTime = read("end"),
      startDate = new Date(date + "T00:00:00Z");
    if (!read("name") || !date || !startTime || endTime <= startTime) {
      setError("Give the event a name, date and an end time after its start.");
      return;
    }
    const values = {
      name: read("name"),
      startDate,
      endDate: startDate,
      room: read("room") || null,
      startTime,
      endTime,
      capacity: Number(read("capacity")),
      time: startTime + " - " + endTime,
      dayOfWeek: startDate.toLocaleDateString("en-US", {
        weekday: "short",
        timeZone: "UTC",
      }),
      recurringPattern: "one_time" as const,
    };
    try {
      if (selected) await update.mutateAsync({ ...values, id: selected.id });
      else await create.mutateAsync(values);
      void utils.classes.invalidate();
      setQ("");
      setView(date < day ? "Past" : "Upcoming");
      setEdit(null);
      toast.success("Event saved to the class schedule");
    } catch {
      setError(
        "Could not save the event. Check the capacity and school access."
      );
    }
  };
  if (!auth.data)
    return (
      <SchoolWorkspace title="School events">
        <QueryState
          loading={auth.isLoading}
          error={auth.isError}
          retry={() => void auth.refetch()}
          empty
          message="Sign in to see your school’s event calendar."
          action={
            <div className="school-line">
              <Link className="school-btn primary" to="/login">
                Sign in
              </Link>
              <Link className="school-btn" to="/student-schedule">
                Student schedule
              </Link>
            </div>
          }
        />
      </SchoolWorkspace>
    );
  return (
    <SchoolWorkspace
      title="Events"
      description="One-time classes, workshops and camps."
      actions={
        <>
          <Link className="school-btn" to="/classes">
            Class schedule
          </Link>
          {canAdd && (
            <button className="school-btn primary" onClick={() => open(0)}>
              <Plus size={16} />
              Add event
            </button>
          )}
        </>
      }
    >
      <div className="school-toolbar">
        <div className="school-tabs" role="group" aria-label="Event dates">
          {[
            "Upcoming",
            "Past",
            ...(rows.some(e => !e.date) || view === "Undated"
              ? ["Undated"]
              : []),
          ].map(v => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              {v}
            </button>
          ))}
        </div>
        <WorkspaceSearch
          label="Search events, rooms or instructors"
          value={q}
          onChange={setQ}
        />
      </div>
      <QueryState
        loading={query.isLoading}
        error={query.isError}
        retry={() => void query.refetch()}
        empty={!shown.length}
        message={
          q ? "No matching events" : "No " + view.toLowerCase() + " events"
        }
        action={
          q ? (
            <button className="school-btn" onClick={() => setQ("")}>
              Clear search
            </button>
          ) : (
            <Link className="school-btn" to="/classes">
              Browse weekly classes
            </Link>
          )
        }
      >
        <div className="school-grid">
          {shown.map(r => (
            <article key={r.id} className="school-panel">
              <div className="school-row">
                <strong className="school-hot">
                  {r.date
                    ? new Date(r.date + "T00:00:00Z").toLocaleDateString(
                        "en-US",
                        {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                          timeZone: "UTC",
                        }
                      )
                    : "No date set"}
                </strong>
                {canAdd && (
                  <button
                    className="school-icon"
                    title="Edit event"
                    aria-label={"Edit " + r.name}
                    onClick={() => open(r.id)}
                  >
                    <Pencil size={16} />
                  </button>
                )}
              </div>
              <div>
                <h2>{r.name}</h2>
                <p className="school-muted">
                  {[r.program, r.instructor].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="school-contact">
                <Clock size={16} />
                {r.time}
              </div>
              {r.room && (
                <div className="school-contact">
                  <MapPin size={16} />
                  {r.room}
                </div>
              )}
              <div>
                <div className="school-row">
                  <span className="school-contact">
                    <Users size={16} />
                    {r.enrolled} of {r.capacity} enrolled
                  </span>
                  {r.enrolled >= r.capacity && (
                    <span className="school-pill active">Full</span>
                  )}
                </div>
                <div className="school-bar">
                  <i
                    style={{
                      width:
                        Math.min(
                          100,
                          (100 * r.enrolled) / Math.max(1, r.capacity)
                        ) + "%",
                    }}
                  />
                </div>
              </div>
              <div className="school-foot">
                <Link className="school-btn" to={"/classes?classId=" + r.id}>
                  Roster
                </Link>
                {r.date && r.startTime && r.endTime && (
                  <button
                    className="school-btn"
                    onClick={() => calendar(r, r.date)}
                  >
                    <CalendarPlus size={16} />
                    Calendar
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </QueryState>
      <Dialog
        open={edit !== null}
        onOpenChange={v => {
          if (!v && !busy) setEdit(null);
        }}
      >
        <DialogContent className="school-dialog" data-school-theme={theme}>
          <DialogHeader>
            <DialogTitle>{selected ? "Edit event" : "Add event"}</DialogTitle>
            <DialogDescription>
              Save a one-time class in school-local time. Add students from its
              roster.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save}>
            <label>
              Event name
              <input
                name="name"
                required
                maxLength={255}
                defaultValue={selected?.name}
              />
            </label>
            <div className="school-form-grid">
              <label>
                Date
                <input
                  type="date"
                  name="date"
                  required
                  defaultValue={selected?.date || day}
                />
              </label>
              <label>
                Capacity
                <input
                  type="number"
                  name="capacity"
                  min={Math.max(1, selected?.enrolled ?? 0)}
                  max={10000}
                  required
                  defaultValue={selected?.capacity ?? 20}
                />
              </label>
              <label>
                Starts
                <input
                  type="time"
                  name="start"
                  required
                  defaultValue={selected?.startTime || "16:00"}
                />
              </label>
              <label>
                Ends
                <input
                  type="time"
                  name="end"
                  required
                  defaultValue={selected?.endTime || "17:00"}
                />
              </label>
            </div>
            <label>
              Room
              <input
                name="room"
                maxLength={100}
                defaultValue={selected?.room ?? ""}
              />
            </label>
            {error && (
              <p className="school-error" role="alert">
                {error}
              </p>
            )}
            <div className="school-line">
              <button
                type="button"
                className="school-btn"
                disabled={busy}
                onClick={() => setEdit(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="school-btn primary"
                disabled={busy}
              >
                {busy ? "Saving…" : "Save event"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </SchoolWorkspace>
  );
}
