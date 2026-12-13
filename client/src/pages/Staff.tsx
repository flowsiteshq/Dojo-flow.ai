import { useState, useRef, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Archive,
  ArrowUpRight,
  Camera,
  Mail,
  Pencil,
  Phone,
  Plus,
  Upload,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useTheme } from "@/contexts/ThemeContext";
import { trpc } from "@/lib/trpc";
import {
  QueryState,
  SchoolWorkspace,
  WorkspaceSearch,
} from "./SchoolWorkspace";

const roles = [
  "Instructor",
  "Coach",
  "Trainer",
  "Assistant",
  "Manager",
  "Front Desk",
  "Owner",
];
const blank = {
  first_name: "",
  last_name: "",
  email: "",
  phone: "",
  role: "Instructor",
  bio: "",
  photo_url: "",
};
type Person = typeof blank & { id: number; archived?: boolean };
const fullName = (person: typeof blank) =>
  [person.first_name, person.last_name].filter(Boolean).join(" ");
const group = (role: string) =>
  ["Coach", "Trainer", "Instructor"].includes(role)
    ? "Teaching"
    : role === "Assistant"
      ? "Assistants"
      : "Administration";
async function directory() {
  const res = await fetch("/api/staff?includeArchived=1", {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Unable to load the staff directory.");
  const rows: Person[] = await res.json();
  if (!Array.isArray(rows)) throw new Error("Invalid directory response");
  return { rows, canEdit: res.headers.get("X-Staff-Manage") === "1" };
}

export default function Staff() {
  const { theme } = useTheme(),
    utils = trpc.useUtils();
  const auth = trpc.auth.me.useQuery();
  const query = useQuery({
    queryKey: ["staff-directory", auth.data?.id, auth.data?.activeOrgId],
    queryFn: directory,
    enabled: !!auth.data,
    retry: 1,
    staleTime: 0,
    refetchOnMount: "always",
    gcTime: 0,
  });
  const rows = query.data?.rows ?? [],
    canEdit = query.data?.canEdit ?? false;
  const [q, setQ] = useState(""),
    [filter, setFilter] = useState("All staff");
  const [mode, setMode] = useState<
      "create" | "edit" | "archive" | "restore" | null
    >(null),
    [id, setId] = useState<number | null>(null);
  const [form, setForm] = useState(blank),
    [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null),
    upload = trpc.upload.uploadAttachment.useMutation();
  const busy = saving || upload.isPending;
  const open = (next: NonNullable<typeof mode>, p?: Person) => {
    setId(p?.id ?? null);
    setForm(
      p
        ? {
            first_name: p.first_name,
            last_name: p.last_name,
            role: p.role,
            phone: p.phone,
            email: p.email,
            bio: p.bio,
            photo_url: p.photo_url,
          }
        : blank
    );
    setError("");
    setMode(next);
  };
  const set = (key: keyof typeof blank, value: string) => {
    setForm(old => ({ ...old, [key]: value }));
    setError("");
  };
  const selectPhoto = async (image?: File) => {
    if (!image || busy) return;
    if (!/^image\/(jpeg|png|webp)$/.test(image.type) || image.size > 5242880) {
      setError("Choose a JPEG, PNG or WebP image under 5 MB.");
      return;
    }
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Image cannot be read."));
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(image);
      });
      const result = await upload.mutateAsync({
        fileName: "staff-" + Date.now() + "-" + image.name,
        fileType: image.type,
        fileData: data,
        fileSize: image.size,
        context: "general",
      });
      if (!result.url || result.url.length > 500)
        throw new Error("Invalid photo URL");
      set("photo_url", result.url);
    } catch {
      setError("Photo upload failed. Retry or save without a new photo.");
    }
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !canEdit) return;
    if (mode !== "archive" && !form.first_name.trim()) {
      setError("Enter a first name.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(
        "/api/staff" +
          (id ? "/" + id : "") +
          (mode === "restore" ? "/restore" : ""),
        {
          method: mode === "archive" ? "DELETE" : id ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body:
            mode === "archive" || mode === "restore"
              ? undefined
              : JSON.stringify(form),
        }
      );
      const result = await res.json();
      if (!res.ok || !result.success) {
        setError(result.error || "The directory was not updated.");
        return;
      }
      toast.success(
        mode === "restore"
          ? "Staff member restored"
          : mode === "archive"
            ? "Staff member archived"
            : id
              ? "Staff changes saved"
              : "Staff member added"
      );
      setMode(null);
      setFilter("All staff");
      setQ("");
      void query.refetch();
      void utils.classes.getInstructors.invalidate();
      void utils.staff.getInstructors.invalidate();
    } catch {
      setError(
        "Could not confirm the update. Refresh the directory before retrying."
      );
    } finally {
      setSaving(false);
    }
  };
  const visible = rows.filter(r => !r.archived);
  const inactive = rows.length - visible.length;
  const shown = (
    filter === "Archived" ? rows.filter(r => r.archived) : visible
  ).filter(
    r =>
      (filter === "All staff" ||
        filter === "Archived" ||
        group(r.role) === filter) &&
      [fullName(r), r.role, r.email, r.phone, r.bio]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase())
  );
  const clear = () => {
    setQ("");
    setFilter("All staff");
  };
  return (
    <SchoolWorkspace
      title="Staff"
      description="Your team directory and teaching contacts."
      actions={
        <>
          <Link to="/classes" className="school-btn">
            Class schedule <ArrowUpRight size={16} />
          </Link>
          {canEdit && (
            <button
              className="school-btn primary"
              onClick={() => open("create")}
            >
              <Plus size={16} />
              Add staff
            </button>
          )}
        </>
      }
    >
      <QueryState
        loading={auth.isLoading || query.isLoading}
        error={auth.isError || (!auth.isLoading && !auth.data) || query.isError}
        retry={() => (auth.data ? void query.refetch() : void auth.refetch())}
      >
        <div className="school-toolbar">
          <div
            className="school-tabs school-staff-tabs"
            role="group"
            aria-label="Team roles"
          >
            {[
              "All staff",
              "Teaching",
              "Assistants",
              "Administration",
              ...(canEdit && inactive ? ["Archived"] : []),
            ].map(key => (
              <button
                key={key}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {key}{" "}
                <span>
                  {key === "Archived"
                    ? inactive
                    : key === "All staff"
                      ? visible.length
                      : visible.filter(r => group(r.role) === key).length}
                </span>
              </button>
            ))}
          </div>
          <WorkspaceSearch
            value={q}
            onChange={setQ}
            label="Search names, roles or contact details"
          />
        </div>
        <QueryState
          empty={!shown.length}
          message={
            !visible.length && inactive && !q
              ? "All staff are archived"
              : rows.length
                ? "No matching staff"
                : "No staff in the directory"
          }
          action={
            !visible.length && inactive && !q ? (
              <button
                className="school-btn"
                onClick={() => setFilter("Archived")}
              >
                View archive
              </button>
            ) : rows.length ? (
              <button className="school-btn" onClick={clear}>
                Clear filters
              </button>
            ) : canEdit ? (
              <button className="school-btn" onClick={() => open("create")}>
                Add first team member
              </button>
            ) : (
              <p className="school-muted">
                A school administrator can add staff.
              </p>
            )
          }
        >
          <div className="school-grid">
            {shown.map(r => (
              <article className="school-panel" key={r.id}>
                <div className="school-identity">
                  {r.photo_url ? (
                    <img
                      loading="lazy"
                      className="school-avatar"
                      alt=""
                      src={r.photo_url}
                    />
                  ) : (
                    <span className="school-avatar">
                      {(r.first_name[0] || "") + (r.last_name[0] || "")}
                    </span>
                  )}
                  <div>
                    <h2>{fullName(r)}</h2>
                    <span className="school-muted">{r.role}</span>
                  </div>
                </div>
                {r.bio && <p className="school-muted">{r.bio}</p>}
                {r.email && (
                  <a className="school-contact" href={"mailto:" + r.email}>
                    <Mail size={16} />
                    {r.email}
                  </a>
                )}
                {r.phone && (
                  <a
                    className="school-contact"
                    href={"tel:" + r.phone.replace(/[^0-9+]/g, "")}
                  >
                    <Phone size={16} />
                    {r.phone}
                  </a>
                )}
                {!r.phone && !r.email && (
                  <p className="school-muted">No contact details</p>
                )}
                {canEdit && r.archived ? (
                  <div className="school-foot">
                    <span className="school-pill">Archived</span>
                    <button
                      className="school-btn"
                      onClick={() => open("restore", r)}
                    >
                      Restore
                    </button>
                  </div>
                ) : (
                  canEdit && (
                    <div className="school-foot">
                      <button
                        className="school-btn"
                        onClick={() => open("edit", r)}
                      >
                        <Pencil size={15} />
                        Edit profile
                      </button>
                      <button
                        className="school-icon"
                        aria-label={"Archive " + fullName(r)}
                        title="Archive"
                        onClick={() => open("archive", r)}
                      >
                        <Archive size={17} />
                      </button>
                    </div>
                  )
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
          data-school-theme={theme}
          className="school-dialog sm:max-w-[580px]"
        >
          <DialogHeader>
            <DialogTitle>
              {mode === "restore"
                ? "Restore " + fullName(form) + "?"
                : mode === "archive"
                  ? "Archive " + fullName(form) + "?"
                  : mode === "edit"
                    ? "Edit staff profile"
                    : "Add staff member"}
            </DialogTitle>
            <DialogDescription>
              {mode === "restore"
                ? "This profile will reappear in the active directory. Account access is unchanged."
                : mode === "archive"
                  ? "Remove this person from the active directory and instructor picker. Their record and existing class assignments are kept."
                  : "Directory roles describe responsibilities. They do not grant login access."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save}>
            {mode !== "archive" && mode !== "restore" && (
              <>
                <div
                  className="school-photo-target"
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => {
                    e.preventDefault();
                    void selectPhoto(e.dataTransfer.files[0]);
                  }}
                >
                  {form.photo_url && (
                    <img
                      src={form.photo_url}
                      alt="Staff preview"
                      className="school-avatar"
                    />
                  )}
                  {([file, camera] as const).map((ref, i) => (
                    <input
                      type="file"
                      ref={ref}
                      key={i}
                      hidden
                      accept="image/png,image/jpeg,image/webp"
                      capture={i ? "user" : undefined}
                      onChange={e => {
                        void selectPhoto(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  ))}
                  <button
                    type="button"
                    className="school-btn"
                    disabled={busy}
                    onClick={() => file.current?.click()}
                  >
                    <Upload size={15} />
                    {upload.isPending ? "Uploading…" : "Upload photo"}
                  </button>
                  <button
                    type="button"
                    className="school-btn"
                    disabled={busy}
                    onClick={() => camera.current?.click()}
                  >
                    <Camera size={15} />
                    Camera
                  </button>
                  {form.photo_url && (
                    <button
                      type="button"
                      className="school-icon"
                      aria-label="Remove photo"
                      disabled={busy}
                      onClick={() => set("photo_url", "")}
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>
                <div className="school-form-grid">
                  <label>
                    First name
                    <input
                      required
                      maxLength={150}
                      value={form.first_name}
                      onChange={e => set("first_name", e.target.value)}
                    />
                  </label>
                  <label>
                    Last name
                    <input
                      maxLength={104}
                      value={form.last_name}
                      onChange={e => set("last_name", e.target.value)}
                    />
                  </label>
                </div>
                <div className="school-form-grid">
                  <label>
                    Email
                    <input
                      type="email"
                      value={form.email}
                      maxLength={320}
                      onChange={e => set("email", e.target.value)}
                    />
                  </label>
                  <label>
                    Phone
                    <input
                      type="tel"
                      maxLength={20}
                      value={form.phone}
                      onChange={e => set("phone", e.target.value)}
                    />
                  </label>
                </div>
                <label>
                  Role
                  <select
                    value={form.role}
                    onChange={e => set("role", e.target.value)}
                  >
                    {roles.map(r => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Bio or specialties
                  <textarea
                    rows={2}
                    maxLength={4000}
                    value={form.bio}
                    onChange={e => set("bio", e.target.value)}
                  />
                </label>
              </>
            )}
            {error && (
              <p className="school-error" role="alert">
                {error}
              </p>
            )}
            <div className="school-line">
              <button
                type="button"
                disabled={busy}
                className="school-btn"
                onClick={() => setMode(null)}
              >
                Cancel
              </button>
              <button className="school-btn primary" disabled={busy}>
                {saving
                  ? "Saving…"
                  : mode === "restore"
                    ? "Restore profile"
                    : mode === "archive"
                      ? "Archive staff member"
                      : mode === "edit"
                        ? "Save changes"
                        : "Add staff member"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </SchoolWorkspace>
  );
}
