import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Award,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronRight,
  CircleUserRound,
  Clock,
  CreditCard,
  House,
  LogOut,
  MessageCircle,
  Moon,
  RefreshCw,
  Send,
  Settings,
  Sun,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useTheme } from "@/contexts/ThemeContext";
import { accessError, clearLegacy, type Destination, PasswordField, useForgetMember } from "./MemberEntry";
import { calendarEntry, localDate, nextMeeting, schoolDays } from "./schedule";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import "./member.css";

type API = inferRouterOutputs<AppRouter>["studentAuth"];
type Person = NonNullable<API["me"]>;
type Dashboard = API["getDashboardData"];
type ClassRow = Dashboard["enrolledClasses"][number];
type Message = API["getMessages"][number];

const tabs = [
  ["dashboard", "Home", House],
  ["schedule", "Schedule", CalendarDays],
  ["belt-tests", "Progress", Award],
  ["payments", "Tuition", CreditCard],
  ["messages", "Messages", MessageCircle],
  ["profile", "Profile", CircleUserRound],
] as const;
const titles: Record<Destination, string> = {
  dashboard: "Your training",
  schedule: "Class schedule",
  "belt-tests": "Rank & attendance",
  payments: "Tuition history",
  messages: "School messages",
  profile: "My profile",
  settings: "Account settings",
};
function path(page: Destination) {
  return "/student-" + page;
}
function messageLink(subject: string) {
  return path("messages") + "?subject=" + encodeURIComponent(subject);
}
function displayDay(value: string | Date | null) {
  const date = localDate(value);
  return date
    ? date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : "Date not set";
}
function displayTime(value: Date) {
  return value.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const safely = (n: number) => Math.max(0, Math.min(100, n));
function Loading() {
  return (
    <div className="mp-note" role="status">
      <RefreshCw className="mp-spin" size={19} /> Loading…
    </div>
  );
}
function Failure({ retry }: { retry: () => void }) {
  return (
    <div className="mp-note" role="alert">
      We couldn’t load this section.{" "}
      <button className="mp-alt" onClick={retry}>
        Try again
      </button>
    </div>
  );
}
function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mp-panel">
      <header>
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}
function NextRank({ data }: { data: Dashboard }) {
  const p = data.beltProgress;
  const rank = p?.currentBelt || data.student.beltRank;
  return (
    <div className="mp-stack">
      <div>
        <div className="mp-rank">{rank || "Not assigned"}</div>
        {p?.nextBelt && <p>Next rank: {p.nextBelt}</p>}
      </div>
      {p ? (
        <>
          <div>
            <div className="mp-spread">
              <b>
                {p.qualifiedClasses} / {p.classesRequired} classes
              </b>
              <span>{safely(p.progressPercent)}%</span>
            </div>
            <progress aria-label="Class requirement progress" max={100} value={safely(p.progressPercent)} />
          </div>
          <p>
            Attendance: {p.qualifiedAttendance === null ? "Not recorded" : p.qualifiedAttendance + "%"} ·
            Goal: {p.attendanceRequired}%
          </p>
          {!!p.nextEvaluationDate && <p>Next evaluation: {displayDay(p.nextEvaluationDate)}</p>}
          {p.isEligible && (
            <span className="mp-positive">
              <CheckCircle2 size={16} /> Eligible for evaluation
            </span>
          )}
        </>
      ) : (
        <p>Your instructor hasn’t recorded progress toward your next rank yet.</p>
      )}
    </div>
  );
}
function meetingLabel(c: Pick<ClassRow, "dayOfWeek" | "recurringPattern" | "startDate" | "time" | "startTime">) {
  const days = schoolDays(c.dayOfWeek)
    .map(i => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][i])
    .join(", ");
  const day = c.recurringPattern === "one_time" ? displayDay(c.startDate) : days || "Schedule pending";
  return [
    day,
    c.time || c.startTime,
    c.recurringPattern === "biweekly"
      ? "Every other week"
      : c.recurringPattern === "monthly"
        ? "Monthly"
        : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
function sortedSchedule(data: Dashboard) {
  return data.enrolledClasses
    .map(c => ({ c, next: nextMeeting(c) }))
    .sort((a, b) => (a.next?.getTime() ?? Infinity) - (b.next?.getTime() ?? Infinity));
}
function addToCalendar(c: ClassRow, date: Date) {
  const url = URL.createObjectURL(
    new Blob([calendarEntry(c, date)], { type: "text/calendar;charset=utf-8" })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "dojo-class-" + c.id + ".ics";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function ScheduleList({ data, compact = false }: { data: Dashboard; compact?: boolean }) {
  const rows = sortedSchedule(data);
  if (!rows.length)
    return (
      <div className="mp-stack">
        <p>No active class enrollments.</p>
        <Link className="mp-link" to={messageLink("Class enrollment")}>
          Ask about joining a class <ArrowRight size={15} />
        </Link>
      </div>
    );
  return (
    <div className="mp-list">
      {rows.slice(0, compact ? 3 : undefined).map(({ c, next }) => (
        <article key={c.enrollmentId} className="mp-row">
          <div className="mp-date">
            {next ? (
              <>
                <span>{next.toLocaleString("en-US", { month: "short" })}</span>
                <strong>{next.getDate()}</strong>
              </>
            ) : (
              <Clock size={21} />
            )}
          </div>
          <div className="mp-grow">
            <h3>{c.name}</h3>
            <p>{next ? displayTime(next) : meetingLabel(c)}</p>
            {!compact && next && <p>{meetingLabel(c)}</p>}
            <p>{[c.instructor, c.room].filter(Boolean).join(" · ")}</p>
          </div>
          {next && (
            <button
              className="mp-icon"
              title="Download next class to calendar"
              aria-label={"Add next " + c.name + " to calendar"}
              onClick={() => addToCalendar(c, next)}
            >
              <CalendarPlus size={19} />
            </button>
          )}
        </article>
      ))}
    </div>
  );
}
function Overview({ data }: { data: Dashboard }) {
  const next = sortedSchedule(data).find(s => s.next);
  return (
    <>
      <div className="mp-feature">
        <div>
          <p>{next ? "Next class" : "Your schedule"}</p>
          <h2>{next ? next.c.name : "Plan your training"}</h2>
          {next?.next && (
            <span>
              {displayTime(next.next)}
              {next.c.room ? " · " + next.c.room : ""}
            </span>
          )}
          <Link to={path("schedule")}>
            View schedule <ArrowRight size={17} />
          </Link>
        </div>
      </div>
      <div className="mp-grid">
        <Panel
          title="My classes"
          action={
            <Link className="mp-link" to={path("schedule")}>
              See all <ChevronRight size={15} />
            </Link>
          }
        >
          <ScheduleList data={data} compact />
        </Panel>
        <Panel
          title="Current rank"
          action={
            <Link className="mp-link" to={path("belt-tests")}>
              Progress <ChevronRight size={15} />
            </Link>
          }
        >
          <NextRank data={data} />
        </Panel>
      </div>
      <Link to={path("messages")} className="mp-card-link">
        <MessageCircle size={23} />
        <div className="mp-grow">
          <h3>
            {data.unread
              ? data.unread + " unread " + (data.unread === 1 ? "message" : "messages")
              : "Contact your school"}
          </h3>
          <p>{data.student.school}</p>
        </div>
        <ChevronRight size={18} />
      </Link>
    </>
  );
}
function Progress({ data }: { data: Dashboard }) {
  const history = trpc.studentAuth.getMyBeltTestRegistrations.useQuery(
    { studentId: data.student.id },
    { retry: false }
  );
  const [all, showAll] = useState(false);
  const attendance = data.attendanceRecords;
  return (
    <>
      <div className="mp-grid">
        <Panel title="Your rank">
          <NextRank data={data} />
        </Panel>
        <Panel
          title="Evaluations"
          action={
            <Link className="mp-link" to={messageLink("Belt evaluation")}>
              Ask instructor <ArrowRight size={15} />
            </Link>
          }
        >
          {history.isLoading ? (
            <Loading />
          ) : history.isError ? (
            <Failure retry={() => void history.refetch()} />
          ) : history.data?.length ? (
            <div className="mp-list">
              {history.data.map(test => (
                <div className="mp-row" key={test.id}>
                  <div className="mp-grow">
                    <h3>
                      {test.currentBelt} · {displayDay(test.registeredAt)}
                    </h3>
                    <p>Registration: {test.status.replaceAll("_", " ")}</p>
                  </div>
                  {test.paymentStatus && <span className="mp-tag">{test.paymentStatus}</span>}
                </div>
              ))}
            </div>
          ) : (
            <p>No registrations recorded. Your instructor can confirm testing dates and fees.</p>
          )}
        </Panel>
      </div>
      <Panel
        title="Recent attendance"
        action={
          attendance.length > 8 && (
            <button className="mp-link" onClick={() => showAll(!all)}>
              {all ? "Show fewer" : "View all " + attendance.length}
            </button>
          )
        }
      >
        {!attendance.length ? (
          <p>Attendance will appear here when your school records it.</p>
        ) : (
          <div className="mp-list">
            {attendance.slice(0, all ? 100 : 8).map(a => (
              <div key={a.id} className="mp-row">
                <div className="mp-grow">
                  <h3>{a.className || "Class"}</h3>
                  <p>{displayDay(a.classDate)}</p>
                </div>
                <span className="mp-tag" data-status={a.status}>
                  {a.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </>
  );
}
function Tuition({ person }: { person: Person }) {
  const records = trpc.studentAuth.getTuition.useQuery({ studentId: person.id }, { retry: false });
  const [filter, setFilter] = useState<"all" | "open" | "paid">("all");
  if (records.isLoading) return <Loading />;
  if (records.isError || !records.data) return <Failure retry={() => void records.refetch()} />;
  const open = records.data.filter(r => r.status === "pending" || r.status === "overdue");
  const rows =
    filter === "all"
      ? records.data
      : filter === "open"
        ? open
        : records.data.filter(r => r.status === "paid");
  return (
    <Panel
      title="School ledger"
      action={
        <Link className="mp-link" to={messageLink("Tuition question")}>
          Billing question <ArrowRight size={15} />
        </Link>
      }
    >
      {records.data.length ? (
        <div className="mp-stack">
          <p>
            {open.length
              ? money.format(open.reduce((s, r) => s + r.amount, 0) / 100) +
                " open across " +
                open.length +
                " " +
                (open.length === 1 ? "entry" : "entries") +
                "."
              : "No open entries shown."}{" "}
            {records.data.length === 150 ? "Showing the latest 150 entries." : ""} Contact your school to make
            a payment.
          </p>
          <div className="mp-segments" aria-label="Filter tuition">
            {(["all", "open", "paid"] as const).map(t => (
              <button key={t} aria-pressed={filter === t} onClick={() => setFilter(t)}>
                {t}
              </button>
            ))}
          </div>
          <div className="mp-list">
            {rows.length ? (
              rows.map(r => (
                <div key={r.id} className="mp-row">
                  <div className="mp-grow">
                    <h3>{money.format(r.amount / 100)}</h3>
                    <p>
                      {r.status === "paid" && r.paidDate
                        ? "Paid " + displayDay(r.paidDate)
                        : "Due " + displayDay(r.dueDate)}
                    </p>
                  </div>
                  <span className="mp-tag" data-status={r.status}>
                    {r.status}
                  </span>
                </div>
              ))
            ) : (
              <p>No matching entries.</p>
            )}
          </div>
        </div>
      ) : (
        <p>No tuition entries have been posted to this account.</p>
      )}
    </Panel>
  );
}
function Messages({ person }: { person: Person }) {
  const location = useLocation();
  const initial = (new URLSearchParams(location.search).get("subject") || "").slice(0, 150);
  const [subject, setSubject] = useState(initial),
    [content, setContent] = useState(""),
    [reply, setReply] = useState<number | undefined>(),
    [expanded, setExpanded] = useState<number | null>(null),
    [filter, setFilter] = useState(""),
    [notice, setNotice] = useState("");
  const composer = useRef<HTMLTextAreaElement>(null);
  const input = { studentId: person.id };
  const utils = trpc.useUtils(),
    messages = trpc.studentAuth.getMessages.useQuery(input, { retry: false, refetchInterval: 60000 });
  const sync = async () => {
    await Promise.all([
      utils.studentAuth.getMessages.invalidate(input),
      utils.studentAuth.getDashboardData.invalidate(input),
    ]);
  };
  const send = trpc.studentAuth.sendMessage.useMutation({
    onSuccess: () => {
      setSubject("");
      setContent("");
      setReply(undefined);
      setNotice("Message sent to " + person.school + ".");
      void sync();
    },
  });
  const read = trpc.studentAuth.markAsRead.useMutation({ onSuccess: () => void sync() });
  const list = messages.data?.filter(m =>
    [m.content, m.senderName, m.subject].join(" ").toLowerCase().includes(filter.trim().toLowerCase())
  );
  function startReply(m: Message) {
    if ((content.trim() || subject !== initial) && !window.confirm("Replace the current draft with a reply?"))
      return;
    setReply(m.parentMessageId || m.id);
    setSubject(("Re: " + (m.subject || "Message").replace(/^re:\s*/i, "")).slice(0, 150));
    setNotice("");
    setContent("");
    composer.current?.focus();
  }
  return (
    <div className="mp-grid mp-messages">
      <Panel title={reply ? "Reply to school" : "New message"}>
        <form
          className="mp-stack"
          onSubmit={e => {
            e.preventDefault();
            if (!content.trim() || send.isPending) return;
            setNotice("");
            send.mutate({
              ...input,
              subject: subject.trim(),
              content: content.trim(),
              parentMessageId: reply,
            });
          }}
        >
          <p>To: {person.school}</p>
          <label className="mp-field">
            Subject
            <input
              value={subject}
              maxLength={150}
              disabled={send.isPending}
              onChange={e => setSubject(e.target.value)}
            />
          </label>
          <label className="mp-field">
            Message
            <textarea
              ref={composer}
              value={content}
              required
              maxLength={4000}
              rows={6}
              disabled={send.isPending}
              onChange={e => setContent(e.target.value)}
            />
          </label>
          <button className="mp-primary" disabled={!content.trim() || send.isPending}>
            <Send size={16} /> {send.isPending ? "Sending…" : "Send message"}
          </button>
          {reply && (
            <button
              type="button"
              className="mp-link"
              disabled={send.isPending}
              onClick={() => {
                setReply(undefined);
                setSubject("");
              }}
            >
              Start a new thread
            </button>
          )}
          {send.error && (
            <p className="mp-error" role="alert">
              {accessError(send.error)}
            </p>
          )}
          {notice && (
            <p role="status" className="mp-positive">
              {notice}
            </p>
          )}
        </form>
      </Panel>
      <Panel
        title="Recent messages"
        action={
          <button className="mp-icon" aria-label="Refresh messages" onClick={() => void messages.refetch()}>
            <RefreshCw size={17} />
          </button>
        }
      >
        {messages.isLoading ? (
          <Loading />
        ) : messages.isError ? (
          <Failure retry={() => void messages.refetch()} />
        ) : !messages.data?.length ? (
          <p>No messages yet.</p>
        ) : (
          <div className="mp-stack">
            <label className="mp-field">
              <input
                aria-label="Search messages"
                type="search"
                placeholder="Search messages"
                value={filter}
                onChange={e => setFilter(e.target.value)}
              />
            </label>
            {read.error && (
              <p role="alert" className="mp-error">
                Could not update read status.
              </p>
            )}
            {!list?.length ? (
              <p>No matching messages.</p>
            ) : (
              <div className="mp-list">
                {list.map(m => {
                  const unread = m.senderType === "staff" && !m.isRead;
                  return (
                    <article key={m.id} className="mp-thread">
                      <button
                        className="mp-thread-title"
                        aria-expanded={expanded === m.id}
                        onClick={() => {
                          setExpanded(expanded === m.id ? null : m.id);
                          if (unread) read.mutate({ ...input, messageId: m.id });
                        }}
                      >
                        <span className="mp-spread">
                          <strong>
                            {unread && <i aria-label="Unread" />}
                            {m.subject || "Message"}
                          </strong>
                          <ChevronRight size={17} />
                        </span>
                        <span>
                          {m.senderType === "student" ? "You" : m.senderName} · {displayDay(m.createdAt)}
                        </span>
                      </button>
                      {expanded === m.id && (
                        <div className="mp-thread-body">
                          <p>{m.content}</p>
                          <button className="mp-link" onClick={() => startReply(m)}>
                            Reply <ArrowRight size={14} />
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}
function Profile({ person }: { person: Person }) {
  return (
    <Panel
      title="Student record"
      action={
        <Link className="mp-link" to={path("settings")}>
          <Settings size={15} /> Account settings
        </Link>
      }
    >
      <dl className="mp-facts">
        {[
          ["Name", person.firstName + " " + person.lastName],
          ["School", person.school],
          ["Email", person.email],
          ["Mobile", person.phone],
          ["Program", person.program],
          ["Enrollment", person.status],
          ["Belt", person.beltRank],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || "Not recorded"}</dd>
          </div>
        ))}
      </dl>
      <Link to={messageLink("Update my student record")} className="mp-alt">
        Request a correction <ArrowRight size={15} />
      </Link>
    </Panel>
  );
}
function SettingsPage({ person, data }: { person: Person; data?: Dashboard }) {
  const [current, setCurrent] = useState(""),
    [next, setNext] = useState(""),
    [again, setAgain] = useState(""),
    [error, setError] = useState(""),
    [changed, setChanged] = useState(false);
  const utils = trpc.useUtils(),
    forget = useForgetMember(),
    navigate = useNavigate();
  const change = trpc.studentAuth.changePassword.useMutation(),
    reminder = trpc.studentAuth.setReminder.useMutation({
      onSuccess: () => utils.studentAuth.getDashboardData.invalidate({ studentId: person.id }),
    });
  return (
    <div className="mp-grid">
      <Panel title="Password">
        <form
          className="mp-stack"
          onSubmit={async e => {
            e.preventDefault();
            if (change.isPending) return;
            setError("");
            if (next !== again) {
              setError("The passwords don’t match.");
              return;
            }
            try {
              await change.mutateAsync({ currentPassword: current, newPassword: next });
              setChanged(true);
              forget();
              navigate("/student-login", { replace: true });
            } catch (err) {
              setError(accessError(err));
            }
          }}
        >
          <p>Use at least 10 characters. You'll need to sign in again.</p>
          <PasswordField label="Current password" value={current} set={setCurrent} />
          <PasswordField label="New password" value={next} set={setNext} next />
          <PasswordField label="Confirm password" value={again} set={setAgain} next visibleControl={false} />
          {error && (
            <p role="alert" className="mp-error">
              {error}
            </p>
          )}
          <button className="mp-primary" disabled={change.isPending || changed}>
            {change.isPending ? "Saving…" : "Change password"}
          </button>
        </form>
      </Panel>
      <Panel title="Class reminders">
        <div className="mp-stack">
          <p>
            Choose which classes may send text reminders to your number on file. Delivery depends on your
            school’s messaging service.
          </p>
          {!data ? (
            <p>Enrollment settings aren’t available.</p>
          ) : !data.enrolledClasses.length ? (
            <p>No active enrollments.</p>
          ) : (
            data.enrolledClasses.map(c => (
              <label key={c.enrollmentId} className="mp-spread">
                <span>
                  {c.name} · {meetingLabel(c)}
                </span>
                <input
                  type="checkbox"
                  disabled={reminder.isPending || (!person.phone && !c.smsRemindersEnabled)}
                  checked={!!c.smsRemindersEnabled}
                  onChange={e =>
                    reminder.mutate({
                      studentId: person.id,
                      enrollmentId: c.enrollmentId,
                      enabled: e.target.checked,
                    })
                  }
                />
              </label>
            ))
          )}
          {!person.phone && (
            <Link className="mp-link" to={messageLink("Add a mobile number")}>
              Ask your school to add a number
            </Link>
          )}
          {reminder.error && (
            <p role="alert" className="mp-error">
              {accessError(reminder.error)}
            </p>
          )}
          {reminder.isSuccess && (
            <p role="status" className="mp-positive">
              Preference saved.
            </p>
          )}
        </div>
      </Panel>
    </div>
  );
}
function BookingPanel({ person }: { person: Person }) {
  const utils = trpc.useUtils();
  const query = trpc.studentAuth.bookingCatalog.useQuery(undefined, {
    refetchInterval: 30000, retry: false, refetchOnMount: "always",
  });
  const booking = trpc.studentAuth.changeBooking.useMutation({
    onSettled: async () => {
      await Promise.all([query.refetch(), utils.studentAuth.getDashboardData.invalidate()]);
    },
  });
  if (query.isError) return <Panel title="Class enrollment">
    <button className="mp-alt" onClick={() => void query.refetch()}>Retry loading classes</button>
  </Panel>;
  if (!query.data?.length) return null;
  return <Panel title="Class enrollment">
    <p>Changes apply to the entire series, not a single visit. Tuition and membership stay the same.</p>
    {booking.error && <p role="alert">{booking.error.message}</p>}
    {booking.data && <p role="status">{booking.data}</p>}
    <div className="mp-list">
      {query.data.map(c => {
        const label = c.booked ? "Cancel enrollment" : c.waiting ? "Leave waitlist" : c.available ? "Enroll" : "Join waitlist";
        const active = person.status === "Active";
        return <article className="mp-row" key={c.id}>
          <div className="mp-grow">
            <strong>{c.name}</strong>
            <p>{meetingLabel(c)}{c.room ? " · " + c.room : ""}</p>
            <p>{c.booked ? "Enrolled" : c.waiting ? (c.restriction ? "Waitlist on hold · " + c.restriction : "Waitlisted · automatic enrollment when a seat opens") : c.restriction ? c.restriction :
              !active ? "Active membership required" : c.available ? c.available === 1 ? "1 seat open" : c.available + " seats open" : "Full"}</p>
          </div>
          {((active && !c.restriction) || c.booked || c.waiting) && <button
            className={c.booked || c.waiting ? "mp-alt" : "mp-primary"}
            disabled={booking.isPending || query.isFetching}
            onClick={() => {
              const classId = c.id;
              const note = !c.booked && !c.waiting && !c.available ? " You will be enrolled automatically when your turn comes." : "";
              if (!window.confirm(label + " · " + c.name + " (entire series)?" + note)) return;
              if (c.booked) booking.mutate({ classId, action: "cancel", record: c.booked });
              else if (c.waiting) booking.mutate({ classId, action: "leave", record: c.waiting });
              else if (c.available) booking.mutate({ classId, action: "book" });
              else booking.mutate({ classId, action: "wait" });
            }}>{label}</button>}
        </article>;
      })}
    </div>
  </Panel>;
}

function Workspace({ page, person }: { page: Destination; person: Person }) {
  const { theme, setTheme } = useTheme(),
    navigate = useNavigate(),
    forget = useForgetMember();
  const dashboard = trpc.studentAuth.getDashboardData.useQuery(
    { studentId: person.id },
    { retry: false, staleTime: 30000, refetchOnWindowFocus: true }
  );
  const logout = trpc.studentAuth.logout.useMutation({
    onSuccess: () => {
      forget();
      navigate("/student-login", { replace: true });
    },
  });
  const data = dashboard.data;
  const pages = ["dashboard", "schedule", "belt-tests"];
  return (
    <main className="mp-root" data-mp-theme={theme}>
      <div className="mp-mast">
        <div className="mp-bounds">
          <Link className="mp-logo" to="/student-dashboard">
            <img src={theme === "light" ? "/dojoflow-logo-light.png" : "/logo-light.png"} alt="DojoFlow" />
          </Link>
          <span className="mp-school">{person.school}</span>
          <div className="mp-tools">
            <button
              className="mp-icon"
              aria-label={theme === "light" ? "Use dark theme" : "Use light theme"}
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
            >
              {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <Link className="mp-icon" aria-label="Account settings" to={path("settings")}>
              <Settings size={18} />
            </Link>
            <button
              className="mp-alt"
              disabled={logout.isPending}
              onClick={() => logout.mutate()}
              aria-label="Sign out"
            >
              <LogOut size={16} />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </div>
      <div className="mp-bounds mp-content">
        {logout.error && (
          <p role="alert" className="mp-error">
            You’re still signed in. Try signing out again.
          </p>
        )}
        <nav className="mp-nav" aria-label="Student portal">
          {tabs.map(([key, label, Icon]) => (
            <Link aria-current={key === page ? "page" : undefined} key={key} to={path(key)}>
              <Icon size={18} />
              {label}
              {key === "messages" && !!data?.unread && <b>{data.unread}</b>}
            </Link>
          ))}
        </nav>
        <h1>{page === "dashboard" ? "Welcome, " + person.firstName : titles[page]}</h1>
        {pages.includes(page) && !data ? (
          dashboard.isError ? (
            <Failure retry={() => void dashboard.refetch()} />
          ) : (
            <Loading />
          )
        ) : page === "dashboard" && data ? (
          <Overview data={data} />
        ) : page === "schedule" && data ? (
          <div className="mp-stack">
          <BookingPanel person={person} />
          <Panel
            title="Enrolled classes"
            action={
              <Link className="mp-link" to={messageLink("Class schedule")}>
                Contact school <ArrowRight size={15} />
              </Link>
            }
          >
            <ScheduleList data={data} />
          </Panel>
          </div>
        ) : page === "belt-tests" && data ? (
          <Progress data={data} />
        ) : page === "messages" ? (
          <Messages person={person} />
        ) : page === "payments" ? (
          <Tuition person={person} />
        ) : page === "profile" ? (
          <Profile person={person} />
        ) : page === "settings" ? (
          <SettingsPage person={person} data={data} />
        ) : null}
      </div>
    </main>
  );
}
export default function MemberWorkspace({ page }: { page: Destination }) {
  const location = useLocation(),
    { theme } = useTheme();
  const identity = trpc.studentAuth.me.useQuery(undefined, {
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchInterval: 60000,
  });
  const subject = (new URLSearchParams(location.search).get("subject") || "").slice(0, 150);
  useEffect(() => {
    clearLegacy();
  }, []);
  if (identity.isLoading || identity.isError)
    return (
      <main data-mp-theme={theme} className="mp-root mp-entry">
        {identity.isError ? <Failure retry={() => void identity.refetch()} /> : <Loading />}
      </main>
    );
  if (!identity.data) return <Navigate to="/student-login" replace state={{ destination: page, subject }} />;
  return <Workspace key={identity.data.id} person={identity.data} page={page} />;
}
