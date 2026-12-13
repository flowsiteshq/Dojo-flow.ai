import { useState } from "react";
import { Pin } from "lucide-react";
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
import { studentDate } from "./studentRosterModel";
import "./AcademyWorkspace.css";

export function StudentNotesDrawer({
  studentId,
  studentName,
  isOpen,
  onClose,
}: {
  studentId: number;
  studentName: string;
  isOpen: boolean;
  onClose: () => void;
}) {
  const { theme } = useTheme(),
    utils = trpc.useUtils();
  const notes = trpc.students.getNotes.useQuery(
    { studentId },
    { enabled: isOpen }
  );
  const [content, setContent] = useState(""),
    [type, setType] = useState<"manual" | "follow_up" | "action_item">(
      "manual"
    ),
    [pinned, setPinned] = useState(false);
  const refresh = () => void utils.students.getNotes.invalidate({ studentId });
  const add = trpc.students.addNote.useMutation({
    onSuccess: () => {
      setContent("");
      setPinned(false);
      refresh();
      toast.success("Note saved");
    },
    onError: err => toast.error(err.message),
  });
  const complete = trpc.students.completeNote.useMutation({
    onSuccess: refresh,
    onError: err => toast.error(err.message),
  });
  return (
    <Dialog
      open={isOpen}
      onOpenChange={v => {
        if (!v && !add.isPending) onClose();
      }}
    >
      <DialogContent
        data-student-theme={theme}
        className="df-student-dialog ac-modal"
      >
        <DialogHeader>
          <DialogTitle>{studentName}</DialogTitle>
          <DialogDescription>Staff notes and follow-ups</DialogDescription>
        </DialogHeader>
        <form
          className="ac-form"
          onSubmit={e => {
            e.preventDefault();
            if (content.trim() && !add.isPending)
              add.mutate({
                studentId,
                content: content.trim(),
                noteType: type,
                priority: pinned ? "high" : "medium",
              });
          }}
        >
          <label>
            New note
            <textarea
              required
              maxLength={15000}
              value={content}
              rows={3}
              placeholder="What should the team know?"
              onChange={e => setContent(e.target.value)}
            />
          </label>
          <div className="ac-wrap ac-between">
            <select
              aria-label="Note type"
              style={{ width: "auto" }}
              value={type}
              onChange={e => setType(e.target.value as typeof type)}
            >
              <option value="manual">Note</option>
              <option value="follow_up">Follow-up</option>
              <option value="action_item">Action item</option>
            </select>
            <button
              type="button"
              className="df-student-secondary"
              aria-pressed={pinned}
              onClick={() => setPinned(!pinned)}
            >
              <Pin size={15} />
              {pinned ? "Pinned" : "Pin"}
            </button>
            <button
              className="df-student-primary"
              disabled={add.isPending || !content.trim()}
            >
              {add.isPending ? "Saving…" : "Save note"}
            </button>
          </div>
        </form>
        {notes.isError ? (
          <div role="alert" className="ac-error">
            Couldn’t load notes.{" "}
            <button className="ac-link" onClick={() => void notes.refetch()}>
              Retry
            </button>
          </div>
        ) : notes.isLoading ? (
          <p>Loading notes…</p>
        ) : !notes.data?.length ? (
          <p>No notes yet.</p>
        ) : (
          <div className="ac-stack ac-modal-list">
            {notes.data.map(note => {
              const done = note.noteType.endsWith("_done"),
                kind = note.noteType.replace(/_done$/, ""),
                task = kind === "follow_up" || kind === "action_item";
              return (
                <div key={note.id} className="ac-record ac-stack">
                  <div className="ac-wrap ac-between">
                    <small>
                      {!!note.isPinned && "Pinned · "}
                      {note.createdByName || "Staff"} ·{" "}
                      {studentDate(note.createdAt)}
                    </small>
                    {task && (
                      <button
                        className="ac-link"
                        disabled={complete.isPending}
                        onClick={() =>
                          complete.mutate({
                            noteId: note.id,
                            isCompleted: !done,
                          })
                        }
                      >
                        {done
                          ? "Completed · Reopen"
                          : "Complete " +
                            (kind === "follow_up" ? "follow-up" : "action")}
                      </button>
                    )}
                  </div>
                  <div
                    style={{
                      whiteSpace: "pre-wrap",
                      textDecoration: done ? "line-through" : undefined,
                    }}
                  >
                    {note.content}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
