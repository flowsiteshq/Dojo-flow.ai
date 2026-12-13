import { useState } from "react";
import { Link } from "react-router-dom";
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

export default function LeadSourceSettings({
  onClose,
}: {
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const sources = trpc.leadSources.list.useQuery();
  const [name, setName] = useState("");
  const create = trpc.leadSources.create.useMutation({
    onSuccess: () => {
      setName("");
      void sources.refetch();
    },
    onError: err => toast.error(err.message),
  });
  const toggle = trpc.leadSources.toggle.useMutation({
    onSuccess: () => void sources.refetch(),
    onError: err => toast.error(err.message),
  });
  return (
    <Dialog
      open
      onOpenChange={v => {
        if (!v) onClose();
      }}
    >
      <DialogContent
        className="df-student-dialog ac-modal"
        data-student-theme={theme}
      >
        <DialogHeader>
          <DialogTitle>Lead sources</DialogTitle>
          <DialogDescription>
            Manage the sources available when adding leads. Existing records
            keep their original source.
          </DialogDescription>
        </DialogHeader>
        <form
          className="ac-form"
          onSubmit={e => {
            e.preventDefault();
            if (name.trim() && !create.isPending)
              create.mutate({ name: name.trim() });
          }}
        >
          <div className="ac-row">
            <input
              required
              aria-label="New source name"
              maxLength={100}
              placeholder="e.g. Open house"
              value={name}
              onChange={e => setName(e.target.value)}
            />
            <button
              className="df-student-primary"
              style={{ flex: "none" }}
              disabled={create.isPending || !name.trim()}
            >
              Add source
            </button>
          </div>
        </form>
        {sources.isError ? (
          <button
            className="df-student-secondary"
            onClick={() => void sources.refetch()}
          >
            Retry loading sources
          </button>
        ) : sources.isLoading ? (
          <p>Loading sources…</p>
        ) : !sources.data?.length ? (
          <p>No custom sources yet.</p>
        ) : (
          <div className="ac-modal-list ac-stack">
            {sources.data.map(item => (
              <div key={item.id} className="ac-record ac-row ac-between">
                <b>{item.name}</b>
                <button
                  className="df-student-secondary"
                  disabled={toggle.isPending}
                  onClick={() =>
                    toggle.mutate({
                      id: item.id,
                      isActive: item.isActive ? 0 : 1,
                    })
                  }
                >
                  {item.isActive ? "Disable" : "Enable"}
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="ac-footer">
          <Link to="/settings/communication#links" className="ac-link mr-auto">
            Inquiry and referral links →
          </Link>
          <button className="df-student-secondary" onClick={onClose}>
            Done
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
