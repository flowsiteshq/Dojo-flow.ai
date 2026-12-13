import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  Check,
  Copy,
  PackageCheck,
  Printer,
  RotateCw,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useTheme } from "@/contexts/ThemeContext";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
} from "@/components/ui/dialog";
import { QueryState, WorkspaceSearch } from "./SchoolWorkspace";
import { toast } from "sonner";

export const fulfillmentLabels = {
  pending: "Pending",
  handed_out: "Handed out",
  confirmed: "Confirmed",
  disputed: "Disputed",
};
export type FulfillmentStatus = keyof typeof fulfillmentLabels;
export default function MerchandiseFulfillmentContent() {
  const { theme } = useTheme(),
    utils = trpc.useUtils();
  const [q, setQ] = useState(""),
    [status, setStatus] = useState<FulfillmentStatus>("pending");
  const [target, setTarget] = useState<{ id: number; title: string } | null>(
      null
    ),
    [link, setLink] = useState(""),
    [copied, setCopied] = useState(false);
  const stats = trpc.merchandise.getStatistics.useQuery(),
    query = trpc.merchandise.getPendingFulfillments.useQuery({ status });
  const handOut = trpc.merchandise.markHandedOut.useMutation();
  const filter = (key: FulfillmentStatus) => {
    setStatus(key);
    setQ("");
  };
  const reload = () => {
    void utils.merchandise.getPendingFulfillments.invalidate();
    void utils.merchandise.getStatistics.invalidate();
  };
  const rows = (query.data ?? [])
    .filter(row =>
      [row.studentFullName, row.itemName, row.size, row.program]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase())
    )
    .sort((a, b) => (status === "pending" ? a.id - b.id : b.id - a.id));
  const close = () => {
    if (handOut.isPending) return;
    setTarget(null);
    setLink("");
    setCopied(false);
    handOut.reset();
  };
  const submit = async () => {
    if (!target || link || handOut.isPending) return;
    try {
      const result = await handOut.mutateAsync({
        id: target.id,
        sendConfirmation: false,
      });
      setLink(
        window.location.origin + "/confirm-receipt/" + result.confirmationToken
      );
      reload();
    } catch {
      reload();
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      toast.error("Select the receipt link and copy it manually.");
    }
  };
  return (
    <>
      <div className="school-metrics">
        {(Object.keys(fulfillmentLabels) as FulfillmentStatus[]).map(k => (
          <button key={k} onClick={() => filter(k)} aria-pressed={k === status}>
            <span>{fulfillmentLabels[k]}</span>
            <strong className={k === status ? "hot" : ""}>
              {stats.data?.[k === "handed_out" ? "handedOut" : k] ?? "—"}
            </strong>
          </button>
        ))}
      </div>
      <article className="school-panel">
        <div className="school-row">
          <h2>{fulfillmentLabels[status]} items</h2>
          <div className="school-line">
            <button
              className="school-icon"
              title="Refresh queue"
              aria-label="Refresh queue"
              onClick={reload}
              disabled={query.isFetching}
            >
              <RotateCw size={16} />
            </button>
            {!!query.data?.length && (
              <a
                className="school-btn"
                href={"/print-fulfillment-sheet?status=" + status}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Printer size={15} />
                Print all {query.data.length}
              </a>
            )}
          </div>
        </div>
        <div className="school-toolbar">
          <WorkspaceSearch label="Search pickups" value={q} onChange={setQ} />
          <span className="school-muted">
            {query.data ? rows.length + " of " + query.data.length : ""}
          </span>
        </div>
        <QueryState
          loading={query.isLoading || stats.isLoading}
          error={query.isError || stats.isError}
          retry={reload}
          empty={!rows.length}
          message={
            q
              ? "No matching pickups"
              : "No " + fulfillmentLabels[status].toLowerCase() + " items"
          }
          action={
            q ? (
              <button className="school-btn" onClick={() => setQ("")}>
                Clear search
              </button>
            ) : (
              <Link className="school-btn" to="/operations/merchandise/manage">
                Open inventory <ArrowUpRight size={16} />
              </Link>
            )
          }
        >
          <div className="school-list">
            {rows.map(row => (
              <div className="school-row" key={row.id}>
                <div>
                  <Link
                    className="school-line"
                    to={"/students/" + row.studentId}
                  >
                    <h3>{row.studentFullName}</h3>
                    <ArrowUpRight size={14} />
                  </Link>
                  <span className="school-muted">
                    {row.program || "No program"} · Assigned{" "}
                    {String(row.createdAt).slice(0, 10)}
                  </span>
                </div>
                <div>
                  <strong>{row.itemName || "Unlisted item"}</strong>
                  {row.size && (
                    <span className="school-pill" style={{ marginLeft: 8 }}>
                      Size {row.size}
                    </span>
                  )}
                  {status === "disputed" && (
                    <p className="school-error">
                      {row.disputeReason || "No reason given"}
                    </p>
                  )}
                </div>
                {status === "pending" && stats.data?.canHandOut ? (
                  <button
                    className="school-btn"
                    onClick={() =>
                      setTarget({
                        id: row.id,
                        title: [row.studentFullName, row.itemName, row.size]
                          .filter(Boolean)
                          .join(" · "),
                      })
                    }
                  >
                    <PackageCheck size={16} />
                    Hand out
                  </button>
                ) : (
                  <span className="school-pill">
                    {fulfillmentLabels[status]}{" "}
                    {String(row.confirmedAt || row.handedOutAt || "").slice(
                      0,
                      10
                    )}
                  </span>
                )}
              </div>
            ))}
          </div>
        </QueryState>
      </article>
      <Dialog
        open={!!target}
        onOpenChange={v => {
          if (!v) close();
        }}
      >
        <DialogContent className="school-dialog" data-school-theme={theme}>
          <DialogHeader>
            <DialogTitle>
              {link ? "Handoff recorded" : "Confirm handoff?"}
            </DialogTitle>
            <DialogDescription>{target?.title}</DialogDescription>
          </DialogHeader>
          {link ? (
            <>
              <p className="school-muted">
                Copy this private link now and share it only with the recipient.
                It works once for seven days. No message was sent.
              </p>
              <input
                type="text"
                value={link}
                readOnly
                aria-label="Private receipt link"
                onFocus={e => e.currentTarget.select()}
              />
              <div className="school-line">
                <button className="school-btn" onClick={close}>
                  Done
                </button>
                <button className="school-btn primary" onClick={copy}>
                  {copied ? (
                    <>
                      <Check size={16} />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy size={16} />
                      Copy link
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="school-muted">
                Confirm only after handing the item to the student or guardian.
                You’ll get a receipt link to share.
              </p>
              {handOut.isError && (
                <p role="alert" className="school-error">
                  Could not confirm this update. Check the queue before
                  retrying.
                </p>
              )}
              <div className="school-line">
                <button
                  className="school-btn"
                  onClick={close}
                  disabled={handOut.isPending}
                >
                  Cancel
                </button>
                <button
                  className="school-btn primary"
                  onClick={submit}
                  disabled={handOut.isPending}
                >
                  {handOut.isPending ? "Saving…" : "Confirm handoff"}
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
