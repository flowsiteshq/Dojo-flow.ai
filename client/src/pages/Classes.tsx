import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Users, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useTheme } from "@/contexts/ThemeContext";
import ManagementLayout from "@/components/ManagementLayout";
import ClassWorkspace from "@/components/ClassWorkspace";
import OverallSchedule from "@/components/OverallSchedule";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  WEEKDAYS,
  PERIODS,
  classDays,
  classConflicts,
  classTimeLabel,
  readClassTimes,
  type ScheduleClass,
  type Weekday,
} from "@/components/classScheduleModel";
import "@/components/AcademyWorkspace.css";

type Course = ScheduleClass;
const today = () => WEEKDAYS[(new Date().getDay() + 6) % 7];
function ClassEditor({
  item,
  courses,
  close,
  openRoster,
}: {
  item: Course;
  courses: Course[];
  close: () => void;
  openRoster: (course: Course) => void;
}) {
  const { theme } = useTheme();
  const utils = trpc.useUtils();
  const instructors = trpc.classes.getInstructors.useQuery();
  const programs = trpc.kai.programs.list.useQuery({});
  const floors = trpc.floorPlans.list.useQuery();
  const [draft, setDraft] = useState(item);
  const [days, setDays] = useState<Weekday[]>(classDays(item));
  const [error, setError] = useState("");
  const create = trpc.classes.create.useMutation(),
    update = trpc.classes.update.useMutation();
  const busy = create.isPending || update.isPending;
  const change = (values: Partial<Course>) => {
    setError("");
    setDraft(d => ({ ...d, ...values }));
  };
  const { start, end } = readClassTimes(draft);
  const dayOfWeek = days.join(", ");
  const time = classTimeLabel({ ...draft, startTime: start, endTime: end });
  const conflicts = classConflicts(courses, { ...draft, dayOfWeek });
  const existingProgram =
    draft.program && !programs.data?.some(p => p.name === draft.program);
  const existingInstructor =
    draft.instructor &&
    !instructors.data?.some(i => i.id === draft.instructorId);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!draft.name.trim()) return setError("Enter a class name.");
    if (!days.length) return setError("Select at least one training day.");
    if (!start || !end || start >= end)
      return setError("Choose an end time after the start time.");
    const data = {
      name: draft.name.trim(),
      dayOfWeek,
      startTime: start,
      endTime: end,
      time,
      capacity: Number(draft.capacity),
      instructor: draft.instructor || null,
      instructorId: draft.instructorId || null,
      room: draft.room?.trim() || null,
      level: draft.level?.trim() || null,
      program: draft.program || null,
      floorPlanId: draft.floorPlanId || null,
      notes: draft.notes?.trim() || null,
    };
    try {
      if (item.id) await update.mutateAsync({ ...data, id: item.id });
      else await create.mutateAsync(data);
      void utils.classes.invalidate();
      void utils.workspace.invalidate();
      toast.success(item.id ? "Class updated" : "Class added");
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save class.");
    }
  }
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent
        data-student-theme={theme}
        className="df-student-dialog ac-modal"
      >
        <DialogHeader>
          <DialogTitle>{item.id ? "Edit class" : "Add class"}</DialogTitle>
          <DialogDescription>
            {item.recurringPattern && item.recurringPattern !== "weekly"
              ? "This class keeps its existing recurrence."
              : "Choose when this class meets each week."}
          </DialogDescription>
        </DialogHeader>
        <form className="ac-form" onSubmit={save}>
          <label>
            Class name
            <input
              required
              maxLength={255}
              placeholder="e.g. Youth fundamentals"
              value={draft.name}
              onChange={e => change({ name: e.target.value })}
            />
          </label>
          <fieldset>
            <legend>Training days</legend>
            <div className="ac-segment">
              {WEEKDAYS.map(d => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={days.includes(d)}
                  onClick={() => {
                    setError("");
                    setDays(prev =>
                      WEEKDAYS.filter(day =>
                        day === d ? !prev.includes(day) : prev.includes(day)
                      )
                    );
                  }}
                >
                  {d}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="ac-split">
            <label>
              Starts
              <input
                type="time"
                required
                value={draft.startTime ?? ""}
                onChange={e => change({ startTime: e.target.value })}
              />
            </label>
            <label>
              Ends
              <input
                type="time"
                required
                value={draft.endTime ?? ""}
                onChange={e => change({ endTime: e.target.value })}
              />
            </label>
            <label>
              Program
              <select
                value={draft.program ?? ""}
                onChange={e => change({ program: e.target.value })}
              >
                <option value="">Not assigned</option>
                {existingProgram && <option>{draft.program}</option>}
                {programs.data?.map(p => (
                  <option key={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
            <label>
              Level
              <input
                maxLength={50}
                placeholder="All levels"
                value={draft.level ?? ""}
                onChange={e => change({ level: e.target.value })}
              />
            </label>
            <label>
              Instructor
              <select
                value={
                  draft.instructorId ?? (existingInstructor ? "legacy" : "")
                }
                onChange={e => {
                  const i = instructors.data?.find(
                    i => i.id === Number(e.target.value)
                  );
                  change({ instructorId: i?.id, instructor: i?.name });
                }}
              >
                <option value="">Not assigned</option>
                {existingInstructor && (
                  <option value={draft.instructorId ?? "legacy"}>
                    {draft.instructor}
                  </option>
                )}
                {instructors.data?.map(i => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Capacity
              <input
                required
                type="number"
                min={Math.max(1, Number(item.enrolled) || 0)}
                max={10000}
                value={draft.capacity ?? ""}
                onChange={e =>
                  change({
                    capacity: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
            </label>
            <label>
              Floor plan
              <select
                value={draft.floorPlanId ?? ""}
                onChange={e => {
                  const f = floors.data?.find(
                    f => f.id === Number(e.target.value)
                  );
                  change({
                    floorPlanId: f?.id,
                    room: f?.roomName ?? draft.room,
                  });
                }}
              >
                <option value="">No linked room</option>
                {draft.floorPlanId &&
                  !floors.data?.some(f => f.id === draft.floorPlanId) && (
                    <option value={draft.floorPlanId}>
                      {draft.room || "Linked room"}
                    </option>
                  )}
                {floors.data?.map(f => (
                  <option key={f.id} value={f.id}>
                    {f.roomName}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Room label
              <input
                maxLength={100}
                placeholder="Main dojo"
                value={draft.room ?? ""}
                onChange={e => change({ room: e.target.value })}
              />
            </label>
          </div>
          {(programs.isError || instructors.isError || floors.isError) && (
            <div className="ac-info">
              Some scheduling options could not be loaded.{" "}
              <button
                className="ac-link"
                type="button"
                onClick={() => {
                  void programs.refetch();
                  void instructors.refetch();
                  void floors.refetch();
                }}
              >
                Retry
              </button>
            </div>
          )}
          <label>
            Instructor notes
            <textarea
              maxLength={10000}
              rows={2}
              placeholder="Equipment, arrival instructions or class details"
              value={draft.notes ?? ""}
              onChange={e => change({ notes: e.target.value })}
            />
          </label>
          {!!conflicts.length && (
            <div className="ac-info" role="status">
              {conflicts.map(c => (
                <div key={c.id}>
                  {c.reason} also booked for {c.name} · {c.time}
                </div>
              ))}
              Saving will keep both bookings.
            </div>
          )}
          {error && (
            <div role="alert" className="ac-error">
              {error}
            </div>
          )}
          <div className="ac-footer">
            {!!item.id && (
              <button
                className="df-student-secondary mr-auto"
                type="button"
                disabled={busy}
                onClick={() => openRoster(item)}
              >
                <Users size={16} />
                Roster · {item.enrolled ?? 0}
              </button>
            )}
            <button
              className="df-student-secondary"
              type="button"
              disabled={busy}
              onClick={close}
            >
              Cancel
            </button>
            <button
              className="df-student-primary"
              type="submit"
              disabled={busy}
            >
              {busy ? "Saving…" : item.id ? "Save changes" : "Add class"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ClassRoster({ course, close }: { course: Course; close: () => void }) {
  const { theme } = useTheme(),
    utils = trpc.useUtils();
  const [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null),
    [error, setError] = useState("");
  const roster = trpc.classes.getEnrolledStudents.useQuery({
    classId: course.id,
  }, { refetchInterval: 30000 });
  const candidates = trpc.students.getListWithFilters.useQuery(
    {
      search: search.trim() || undefined,
      status: "Active",
      page,
      limit: 12,
      sortBy: "name",
      sortOrder: "asc",
    },
    { enabled: adding }
  );
  const add = trpc.studentAuth.enrollInClass.useMutation(),
    remove = trpc.studentAuth.unenrollFromClass.useMutation();
  const queue = trpc.workspace.waitlist.useQuery({ classId: course.id }, { refetchInterval: 30000 });
  const booking = trpc.workspace.bookingSetting.useQuery({ classId: course.id });
  const configure = trpc.workspace.setBooking.useMutation({
    onSuccess: result => {
      void booking.refetch();
      toast.success(result.enabled ? "Rules saved · booking open" : "Rules saved · booking closed");
    },
    onError: err => toast.error(err.message),
  });
  const waiting = (queue.data ?? []).filter(
    entry => !roster.data?.some(student => student.id === entry.studentId)
  );
  const join = trpc.workspace.joinWaitlist.useMutation(),
    leave = trpc.workspace.leaveWaitlist.useMutation();
  const busy =
    add.isPending ||
    remove.isPending ||
    roster.isFetching ||
    join.isPending ||
    leave.isPending ||
    queue.isFetching;
  async function queueStudent(studentId: number, joinList: boolean) {
    setError("");
    try {
      const input = { studentId, classId: course.id };
      if (joinList) await join.mutateAsync(input);
      else await leave.mutateAsync(input);
      toast.success(joinList ? "Added to waitlist" : "Removed from waitlist");
      void queue.refetch();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update waitlist."
      );
    }
  }
  const full = (roster.data?.length ?? 0) >= (course.capacity ?? Infinity);
  async function change(studentId: number, enroll: boolean) {
    setError("");
    try {
      const input = {
        studentId,
        classId: course.id,
        smsRemindersEnabled: false,
      };
      if (enroll) await add.mutateAsync(input);
      else await remove.mutateAsync(input);
      toast.success(enroll ? "Student enrolled" : "Registration removed");
      setRemoving(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to change enrollment."
      );
    } finally {
      void utils.classes.invalidate();
      void utils.workspace.invalidate();
    }
  }
  const rows = adding ? candidates.data?.students : roster.data;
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
          <DialogTitle>{course.name}</DialogTitle>
          <DialogDescription>
            {classDays(course).join(", ")} · {classTimeLabel(course)} ·{" "}
            {roster.data?.length ?? "—"} / {course.capacity} enrolled
          </DialogDescription>
        </DialogHeader>
        {booking.isError && <p role="alert">Unable to load member booking settings. <button onClick={()=>void booking.refetch()}>Retry</button></p>}
        {booking.data?.canManage && (booking.data.enabled || (course.recurringPattern && course.recurringPattern !== "one_time")) && (
          <details className="rounded-xl border p-3 text-sm">
            <summary className="cursor-pointer font-semibold">Member booking · {booking.data.enabled ? "Open" : "Closed"}</summary>
            <form key={JSON.stringify(booking.data)} className="mt-3 grid gap-3" onSubmit={event=>{
              event.preventDefault();
              const data=new FormData(event.currentTarget);
              const val=(name:string)=>String(data.get(name)??"").trim();
              const minAge=val("min")?Number(val("min")):null;
              const maxAge=val("max")?Number(val("max")):null;
              if(minAge!==null&&maxAge!==null&&minAge>maxAge){toast.error("Minimum age cannot exceed maximum age.");return;}
              const enabled=data.has("open");
              if(enabled&&!booking.data?.enabled&&!window.confirm("Open this series to all active students who meet the saved requirements? Waitlist admission is automatic. No fees will be charged."))return;
              configure.mutate({classId:course.id,enabled,limits:{minAge,maxAge,program:val("program"),belt:val("belt"),clearTuition:data.has("tuition")}});
            }}>
              <label><input name="open" type="checkbox" defaultChecked={booking.data.enabled}/> Allow enrollment for the entire series</label>
              <p className="text-xs leading-relaxed">Leave fields blank for no restriction. Age uses date of birth. Program and belt must match the student record exactly, ignoring case.</p>
              <div className="grid grid-cols-2 gap-2">
                <label>Minimum age<input className="block w-full rounded-lg border bg-transparent p-2" name="min" type="number" min={0} max={125} defaultValue={booking.data.limits?.minAge??""}/></label>
                <label>Maximum age<input className="block w-full rounded-lg border bg-transparent p-2" name="max" type="number" min={0} max={125} defaultValue={booking.data.limits?.maxAge??""}/></label>
                <label>Program<input className="block w-full rounded-lg border bg-transparent p-2" name="program" maxLength={100} defaultValue={booking.data.limits?.program??""}/></label>
                <label>Belt rank<input className="block w-full rounded-lg border bg-transparent p-2" name="belt" maxLength={100} defaultValue={booking.data.limits?.belt??""}/></label>
              </div>
              <label><input name="tuition" type="checkbox" defaultChecked={!!booking.data.limits?.clearTuition}/> Require no overdue tuition</label>
              <p className="text-xs leading-relaxed">Applies to new member bookings and automatic waitlist admission. Existing enrollments and manual staff decisions are unchanged. No fees are charged.</p>
              <button disabled={configure.isPending||booking.isFetching} className="rounded-lg bg-red-700 px-4 py-2 font-semibold text-white" type="submit">{configure.isPending?"Saving…":"Save booking rules"}</button>
            </form>
          </details>
        )}
        <div className="ac-segment">
          {["Class roster", "Enroll students"].map((s, i) => (
            <button
              key={s}
              aria-pressed={adding === !!i}
              onClick={() => {
                setAdding(!!i);
                setError("");
                setRemoving(null);
              }}
            >
              {s}
            </button>
          ))}
        </div>
        {adding && (
          <div className="ac-form">
            <input
              type="search"
              value={search}
              placeholder="Search active students by name, email or phone"
              aria-label="Search students"
              onChange={e => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
        )}
        {adding && full && (
          <div className="ac-info">
            Class full. Add an active student to the waitlist or free up a seat.
          </div>
        )}
        {queue.isError && (
          <div role="alert" className="ac-error">
            Waitlist unavailable.{" "}
            <button className="ac-link" onClick={() => void queue.refetch()}>
              Retry
            </button>
          </div>
        )}
        {!adding && roster.data && !!waiting.length && (
          <div className="ac-stack">
            <h3>Waitlist · {waiting.length}</h3>
            {waiting.map((person, index) => (
              <div
                key={person.studentId}
                className="ac-record ac-wrap ac-between"
              >
                <b>
                  {index + 1}. {person.name}
                </b>
                <div className="ac-wrap">
                  <button
                    className="ac-link"
                    disabled={busy}
                    onClick={() => queueStudent(person.studentId, false)}
                  >
                    Remove
                  </button>
                  <button
                    className="df-student-secondary"
                    disabled={busy || full}
                    onClick={() => change(person.studentId, true)}
                  >
                    Enroll
                  </button>
                </div>
              </div>
            ))}
            <h3>Enrolled · {roster.data.length}</h3>
          </div>
        )}
        {error && (
          <div role="alert" className="ac-error">
            {error}
          </div>
        )}
        {roster.isError || (adding && candidates.isError) ? (
          <div className="ac-error" role="alert">
            Roster unavailable.{" "}
            <button
              className="ac-link"
              onClick={() => {
                void roster.refetch();
                if (adding) void candidates.refetch();
              }}
            >
              Retry
            </button>
          </div>
        ) : !rows || !roster.data ? (
          <p role="status">Loading students…</p>
        ) : (
          <div className="ac-stack ac-modal-list">
            {rows.length === 0 ? (
              <p>
                {adding ? "No matching students." : "No students enrolled yet."}
              </p>
            ) : (
              rows.map(s => {
                const enrolled = roster.data.some(item => item.id === s.id);
                const queued = waiting.some(
                  person => person.studentId === s.id
                );
                return (
                  <div className="ac-record ac-wrap ac-between" key={s.id}>
                    <div>
                      <Link to={"/students/" + s.id}>
                        {s.firstName} {s.lastName}
                      </Link>
                      <small>
                        {[s.program, s.beltRank].filter(Boolean).join(" · ")}
                      </small>
                    </div>
                    {adding ? (
                      <button
                        className="df-student-secondary"
                        disabled={
                          enrolled ||
                          busy ||
                          (full && (queue.isError || queued))
                        }
                        onClick={() =>
                          full ? queueStudent(s.id, true) : change(s.id, true)
                        }
                      >
                        {enrolled
                          ? "Enrolled"
                          : full
                            ? queued
                              ? "Waitlisted"
                              : "Waitlist"
                            : "Enroll"}
                      </button>
                    ) : removing === s.id ? (
                      <div className="ac-wrap">
                        <button
                          className="df-student-secondary"
                          onClick={() => setRemoving(null)}
                        >
                          Cancel
                        </button>
                        <button
                          disabled={busy}
                          className="df-student-primary"
                          onClick={() => change(s.id, false)}
                        >
                          Confirm removal
                        </button>
                      </div>
                    ) : (
                      <button
                        className="df-student-secondary"
                        disabled={busy}
                        onClick={() => setRemoving(s.id)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
        {adding && Number(candidates.data?.total) > 12 && (
          <div className="ac-wrap ac-between">
            <button
              className="df-student-secondary"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            <small>Page {page}</small>
            <button
              className="df-student-secondary"
              disabled={page * 12 >= Number(candidates.data?.total)}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        )}
        <div className="ac-footer">
          {!adding && (
            <button
              className="df-student-primary"
              onClick={() => setAdding(true)}
            >
              <UserPlus size={16} />
              Enroll students
            </button>
          )}
          <button className="df-student-secondary" onClick={close}>
            Done
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function Classes() {
  const { theme } = useTheme(),
    navigate = useNavigate(),
    [params, setParams] = useSearchParams(),
    utils = trpc.useUtils();
  const schedule = trpc.classes.getAll.useQuery(),
    instructors = trpc.classes.getInstructors.useQuery(),
    programs = trpc.kai.programs.list.useQuery({});
  const settings = trpc.kai.settings.getSettings.useQuery();
  const courses = schedule.data || [];
  const [edit, setEdit] = useState<Course | null>(null),
    [roster, setRoster] = useState<Course | null>(null);
  const [selection, setSelection] = useState(false),
    [selected, setSelected] = useState<number[]>([]),
    [toDelete, setDelete] = useState<number[]>([]);
  const remove = trpc.classes.bulkDelete.useMutation({
    onSuccess: ({ deletedCount }) => {
      toast.success(
        deletedCount === 1 ? "Class removed" : deletedCount + " classes removed"
      );
      setDelete([]);
      setSelected([]);
      setSelection(false);
      void utils.classes.invalidate();
      void utils.workspace.invalidate();
    },
    onError: err => toast.error(err.message),
  });
  const openEdit = (c: Course) => {
    const { start, end } = readClassTimes(c);
    setEdit({ ...c, startTime: start, endTime: end });
  };
  const openRoster = (c: Course) => {
    setEdit(null);
    setRoster(c);
  };
  useEffect(() => {
    if (params.get("action") === "add")
      openEdit({
        id: 0,
        name: "",
        dayOfWeek: today(),
        startTime: "16:00",
        endTime: "17:00",
        capacity: 20,
      });
    else if (params.has("classId") && schedule.data) {
      const course = schedule.data.find(
        c => c.id === Number(params.get("classId"))
      );
      if (course) setRoster(course);
      else toast.error("Class not found.");
    } else return;
    setParams({}, { replace: true });
  }, [params, setParams, schedule.data]);
  return (
    <ManagementLayout>
      <ClassWorkspace
        theme={theme}
        classes={courses}
        loading={schedule.isLoading}
        error={schedule.isError}
        instructorCount={instructors.data?.length ?? null}
        programCount={programs.data?.length ?? null}
        onRetry={() => void schedule.refetch()}
        onAdd={(day, period) => {
          const slot = PERIODS.find(p => p.id === period);
          openEdit({
            id: 0,
            name: "",
            dayOfWeek: day || today(),
            startTime: slot?.start || "16:00",
            endTime: slot?.end || "17:00",
            capacity: 20,
          });
        }}
        onEdit={openEdit}
        onEnroll={openRoster}
        onFloor={openEdit}
        onDelete={id => setDelete([id])}
        onPrograms={() => navigate("/programs")}
        selectedIds={selected}
        selectionMode={selection}
        onToggleSelectionMode={() => {
          setSelected([]);
          setSelection(!selection);
        }}
        onToggleClass={id =>
          setSelected(prev =>
            prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
          )
        }
        onSelectAll={setSelected}
        onDeleteSelected={setDelete}
        deleting={remove.isPending}
        printPanel={
          <OverallSchedule
            classes={courses.filter(
              c => !c.recurringPattern || c.recurringPattern === "weekly"
            )}
            isDark={theme !== "light"}
            onClassClick={c =>
              openEdit(courses.find(item => item.id === c.id) ?? c)
            }
            dojoSettings={settings.data}
          />
        }
      />
      {edit && (
        <ClassEditor
          item={edit}
          courses={courses}
          close={() => setEdit(null)}
          openRoster={openRoster}
        />
      )}
      {roster && <ClassRoster course={roster} close={() => setRoster(null)} />}
      <Dialog
        open={!!toDelete.length}
        onOpenChange={open => {
          if (!open) setDelete([]);
        }}
      >
        <DialogContent
          data-student-theme={theme}
          className="df-student-dialog ac-modal"
        >
          <DialogHeader>
            <DialogTitle>
              Remove{" "}
              {toDelete.length === 1
                ? courses.find(c => c.id === toDelete[0])?.name
                : toDelete.length + " classes"}
              ?
            </DialogTitle>
            <DialogDescription>
              These classes will leave the active schedule. Student profiles and
              prior attendance remain.
            </DialogDescription>
          </DialogHeader>
          <div className="ac-footer">
            <button
              className="df-student-secondary"
              onClick={() => setDelete([])}
            >
              Cancel
            </button>
            <button
              className="df-student-primary"
              disabled={remove.isPending}
              onClick={() => remove.mutate({ ids: toDelete })}
            >
              {remove.isPending ? "Removing…" : "Remove from schedule"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </ManagementLayout>
  );
}
