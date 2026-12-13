import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Camera, Edit3, NotebookPen } from "lucide-react";
import { toast } from "sonner";
import { useTheme } from "@/contexts/ThemeContext";
import { trpc } from "@/lib/trpc";
import ManagementLayout from "@/components/ManagementLayout";
import { StudentNotesDrawer } from "@/components/StudentNotesDrawer";
import { PhotoUploadModal } from "@/components/PhotoUploadModal";
import { ContactActions } from "@/components/AcademyContact";
import {
  birthAge,
  studentDate,
  initials,
  fullName,
} from "@/components/studentRosterModel";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import "@/components/AcademyWorkspace.css";

const fields = [
  ["firstName", "First name", "text", 255],
  ["lastName", "Last name", "text", 255],
  ["email", "Email", "email", 320],
  ["phone", "Phone", "tel", 20],
  ["dateOfBirth", "Date of birth", "date", 10],
  ["beltRank", "Belt rank", "text", 100],
  ["program", "Program", "text", 100],
  ["status", "Student status", "select", 20],
  ["guardianName", "Guardian name", "text", 255],
  ["guardianRelationship", "Relationship", "text", 50],
  ["guardianEmail", "Guardian email", "email", 320],
  ["guardianPhone", "Guardian phone", "tel", 20],
  ["streetAddress", "Street address", "text", 255],
  ["city", "City", "text", 100],
  ["state", "State / province", "text", 50],
  ["zipCode", "Postal code", "text", 20],
] as const;
type Field = (typeof fields)[number][0];
type Profile = Record<Field, string | null> & {
  id: number;
  firstName: string;
  lastName: string;
};
function ProfileEditor({
  student,
  close,
}: {
  student: Profile;
  close: () => void;
}) {
  const { theme } = useTheme(),
    utils = trpc.useUtils();
  const [original] = useState(
    () =>
      Object.fromEntries(
        fields.map(([k]) => [
          k,
          k === "dateOfBirth"
            ? (student[k]?.slice(0, 10) ?? "")
            : (student[k] ?? ""),
        ])
      ) as Record<Field, string>
  );
  const [form, setForm] = useState(original),
    [error, setError] = useState("");
  const programs = trpc.kai.programs.list.useQuery({});
  const update = trpc.students.update.useMutation({
    onSuccess: () => {
      void utils.students.invalidate();
      void utils.workspace.invalidate();
      toast.success("Student updated");
      close();
    },
    onError: err => setError(err.message),
  });
  const changes = fields.filter(([k]) => form[k].trim() !== original[k]);
  function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form.firstName.trim() || !form.lastName.trim())
      return setError("Enter the student’s first and last name.");
    if (form.dateOfBirth && birthAge(form.dateOfBirth) === null)
      return setError("Enter a valid date of birth.");
    if (update.isPending || !changes.length) return;
    const patch = Object.fromEntries(
      changes.map(([k]) => [k, form[k].trim() || null])
    );
    update.mutate({ id: student.id, ...patch });
  }
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open && !update.isPending) close();
      }}
    >
      <DialogContent
        className="df-student-dialog ac-modal"
        data-student-theme={theme}
      >
        <DialogHeader>
          <DialogTitle>Edit profile</DialogTitle>
          <DialogDescription>
            {fullName(student)} · Profile changes don’t change billing or class
            registrations.
          </DialogDescription>
        </DialogHeader>
        <form className="ac-form" onSubmit={save}>
          {["Student details", "Parent or guardian", "Home address"].map(
            (heading, index) => (
              <fieldset key={heading}>
                <legend>{heading}</legend>
                <div className="ac-split">
                  {fields
                    .slice([0, 8, 12][index], [8, 12, 16][index])
                    .map(([k, label, type, length]) => (
                      <label key={k}>
                        {label}
                        {k === "status" ? (
                          <select
                            value={form.status}
                            onChange={e =>
                              setForm({ ...form, status: e.target.value })
                            }
                          >
                            <option>Active</option>
                            <option>On Hold</option>
                            <option>Inactive</option>
                          </select>
                        ) : (
                          <input
                            type={type}
                            list={k === "program" ? "program-list" : undefined}
                            required={k === "firstName" || k === "lastName"}
                            maxLength={length}
                            value={form[k]}
                            onChange={e => {
                              setForm({ ...form, [k]: e.target.value });
                              setError("");
                            }}
                          />
                        )}
                      </label>
                    ))}
                </div>
              </fieldset>
            )
          )}
          <datalist id="program-list">
            {programs.data?.map(p => (
              <option key={p.id} value={p.name} />
            ))}
          </datalist>
          {error && (
            <div className="ac-error" role="alert">
              {error}
            </div>
          )}
          <div className="ac-footer">
            <button
              type="button"
              className="df-student-secondary"
              onClick={close}
            >
              Cancel
            </button>
            <button
              className="df-student-primary"
              disabled={!changes.length || update.isPending}
            >
              {update.isPending ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RecordPage({ id }: { id: number }) {
  const { theme } = useTheme(),
    utils = trpc.useUtils();
  const [panel, setPanel] = useState<"edit" | "notes" | "photo" | null>(null);
  const close = () => setPanel(null);
  const detail = trpc.students.getDetail.useQuery({ id }, { enabled: id > 0 });
  const courses = trpc.classes.forStudent.useQuery(
    { studentId: id },
    { enabled: id > 0 }
  );
  const notes = trpc.students.getNotes.useQuery(
    { studentId: id },
    { enabled: id > 0 }
  );
  const photoSaved = () => {
    void utils.students.invalidate();
    toast.success("Photo updated");
    close();
  };
  const upload = trpc.students.uploadPhotoToStudent.useMutation({
    onSuccess: photoSaved,
  });
  const remove = trpc.students.removePhoto.useMutation({
    onSuccess: photoSaved,
  });
  const student = detail.data?.student;
  const age = birthAge(student?.dateOfBirth);
  const address = [
    student?.streetAddress,
    student?.city,
    student?.state,
    student?.zipCode,
  ]
    .filter(Boolean)
    .join(", ");
  const guardian =
    student?.guardianName || student?.guardianEmail || student?.guardianPhone;
  return (
    <section className="df-student-workspace" data-student-theme={theme}>
      <div className="df-student-shell ac-student-profile">
        <div className="ac-wrap ac-between">
          <Link className="df-student-secondary" to="/students">
            <ArrowLeft size={16} />
            Students
          </Link>
          {student && (
            <button
              className="df-student-primary"
              onClick={() => setPanel("edit")}
            >
              <Edit3 size={15} />
              Edit profile
            </button>
          )}
        </div>
        {detail.isLoading ? (
          <section role="status" className="ac-panel">
            Loading profile…
          </section>
        ) : detail.isError ? (
          <section className="ac-panel" role="alert">
            Could not load this profile.
            <button
              className="df-student-secondary"
              onClick={() => void detail.refetch()}
            >
              Retry
            </button>
          </section>
        ) : !student ? (
          <section className="ac-panel">
            Student not found in this school.
          </section>
        ) : (
          <>
            <header className="ac-profile-hero">
              <button
                className="ac-profile-photo"
                aria-label="Change photo"
                onClick={() => setPanel("photo")}
              >
                {student.photoUrl ? (
                  <img src={student.photoUrl} alt="" />
                ) : (
                  initials(student)
                )}
                <Camera size={21} />
              </button>
              <div>
                <h1>{fullName(student)}</h1>
                <p>
                  {[student.status, student.program, student.beltRank]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </header>
            <div className="ac-profile-grid">
              <div className="ac-stack">
                <section className="ac-panel">
                  <h2>Student details</h2>
                  <ContactActions phone={student.phone} email={student.email} />
                  {[
                    [
                      "Contact",
                      [student.phone, student.email]
                        .filter(Boolean)
                        .join(" · "),
                    ],
                    [
                      "Date of birth",
                      student.dateOfBirth &&
                        studentDate(student.dateOfBirth) +
                          (age != null ? " · Age " + age : ""),
                    ],
                    ["Home address", address],
                    ["Joined", studentDate(student.createdAt)],
                  ].map(([label, value]) => (
                    <div key={label} className="ac-record">
                      <small>{label}</small>
                      {value || "Not recorded"}
                    </div>
                  ))}
                </section>
                <section className="ac-panel">
                  <h2>Parent or guardian</h2>
                  {guardian ? (
                    <>
                      <div className="ac-record">
                        <b>{student.guardianName || "Guardian"}</b>
                        {student.guardianRelationship &&
                          " · " + student.guardianRelationship}
                        <small>{student.guardianPhone}</small>
                        <small>{student.guardianEmail}</small>
                      </div>
                      <ContactActions
                        phone={student.guardianPhone}
                        email={student.guardianEmail}
                      />
                    </>
                  ) : (
                    <button
                      className="df-student-secondary"
                      onClick={() => setPanel("edit")}
                    >
                      Add guardian
                    </button>
                  )}
                </section>
              </div>
              <div className="ac-stack">
                <section className="ac-panel">
                  <div className="ac-wrap ac-between">
                    <h2>Class registrations</h2>
                    <Link to="/classes" className="ac-link">
                      View schedule →
                    </Link>
                  </div>
                  {courses.isError ? (
                    <button
                      className="df-student-secondary"
                      onClick={() => void courses.refetch()}
                    >
                      Retry loading classes
                    </button>
                  ) : courses.isLoading ? (
                    <p>Loading classes…</p>
                  ) : !courses.data?.length ? (
                    <p>No active class registrations.</p>
                  ) : (
                    courses.data.map(c => (
                      <div className="ac-record ac-wrap ac-between" key={c.id}>
                        <div>
                          <b>{c.name}</b>
                          <small>
                            {[c.dayOfWeek, c.time, c.instructor, c.room]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        </div>
                        <Link
                          className="ac-link"
                          to={"/classes?classId=" + c.id}
                        >
                          Roster →
                        </Link>
                      </div>
                    ))
                  )}
                </section>
                <section className="ac-panel">
                  <div className="ac-wrap ac-between">
                    <h2>Staff notes</h2>
                    <button
                      className="df-student-secondary"
                      onClick={() => setPanel("notes")}
                    >
                      <NotebookPen size={15} />
                      Manage notes
                    </button>
                  </div>
                  {notes.isError ? (
                    <p>Unable to load notes.</p>
                  ) : notes.isLoading ? (
                    <p>Loading notes…</p>
                  ) : !notes.data?.length ? (
                    <p>No notes yet.</p>
                  ) : (
                    notes.data.slice(0, 3).map(n => (
                      <div className="ac-record" key={n.id}>
                        <small>
                          {!!n.isPinned && "Pinned · "}
                          {n.createdByName} · {studentDate(n.createdAt)}
                        </small>
                        <div className="line-clamp-3">{n.content}</div>
                      </div>
                    ))
                  )}
                </section>
                <section className="ac-panel">
                  <h2>Recent attendance</h2>
                  {!detail.data?.attendance?.length ? (
                    <p>No attendance recorded.</p>
                  ) : (
                    detail.data.attendance.map(a => (
                      <div className="ac-record ac-row ac-between" key={a.id}>
                        <div>
                          <b>{a.className || "Class"}</b>
                          <small>{studentDate(a.classDate)}</small>
                        </div>
                        <span className="capitalize">{a.status}</span>
                      </div>
                    ))
                  )}
                </section>
              </div>
            </div>
            {panel === "edit" && (
              <ProfileEditor student={student} close={close} />
            )}
            {panel === "notes" && (
              <StudentNotesDrawer
                isOpen
                studentId={id}
                studentName={fullName(student)}
                onClose={close}
              />
            )}
            {panel === "photo" && (
              <PhotoUploadModal
                isOpen
                onClose={close}
                currentPhotoUrl={student.photoUrl}
                isLoading={upload.isPending}
                isRemovingPhoto={remove.isPending}
                error={upload.error?.message || remove.error?.message}
                onSave={async (base64Data, mimeType) => {
                  await upload.mutateAsync({
                    studentId: id,
                    base64Data,
                    mimeType,
                  });
                }}
                onRemovePhoto={async () => {
                  await remove.mutateAsync({ studentId: id });
                }}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}
export default function StudentCommandProfile() {
  const { id } = useParams();
  return (
    <ManagementLayout>
      <RecordPage key={id} id={Number(id)} />
    </ManagementLayout>
  );
}
