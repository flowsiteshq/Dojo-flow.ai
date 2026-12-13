import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, RefreshCw, X } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

// Route every purchase through the same server-priced, school-bound checkout.
export function AddCreditsModal({
  onClose,
}: {
  onClose: () => void;
  onSuccess: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return (
    <dialog
      className="df-review"
      ref={dialog}
      aria-label="Add Kai credits"
      onCancel={onClose}
    >
      <div className="df-form">
        <div className="df-heading">
          <h2>Add Kai credits</h2>
          <button type="button" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <p>
          Review your balance and choose a package before going to checkout.
        </p>
        <Link className="df-btn df-red" onClick={onClose} to="/billing/credits">
          View credit packages <ArrowUpRight size={16} />
        </Link>
      </div>
    </dialog>
  );
}

export function CreditsCard() {
  const { user } = useAuth();
  const org = user?.activeOrgId;
  const canManage =
    user?.organizationRole === "admin" || user?.organizationRole === "owner";
  const credit = trpc.credits.getBalance.useQuery(undefined, {
    enabled: Boolean(org),
    retry: false,
    refetchOnMount: "always",
  });
  if (!org) return <Link to="/select-organization">Select a school</Link>;
  if (credit.isLoading) return <p role="status">Checking balance…</p>;
  const balance = credit.data;
  if (!balance || credit.isError) {
    return (
      <div role="alert">
        Credit balance unavailable.{" "}
        <button className="df-btn" onClick={() => credit.refetch()}>
          Retry
        </button>
      </div>
    );
  }
  return (
    <>
      <div className="df-heading">
        <div>
          <strong style={{ fontSize: "2rem" }}>
            {balance.creditsRemaining.toLocaleString()}
          </strong>{" "}
          available
        </div>
        <button
          type="button"
          className="df-btn"
          disabled={credit.isFetching}
          onClick={() => credit.refetch()}
          aria-label="Refresh balance"
        >
          <RefreshCw size={16} />
        </button>
      </div>
      <p>
        {balance.creditsUsed.toLocaleString()} used this period ·{" "}
        {balance.planAllowance.toLocaleString()} included in the plan
      </p>
      {balance.warningLevel !== "none" && (
        <p role="status">
          {balance.creditsRemaining <= 0
            ? "No credits remaining for paid AI requests."
            : "Your school’s credit balance is running low."}
        </p>
      )}
      {canManage && (
        <Link className="df-btn df-red" to="/billing/credits">
          Credit history and packages <ArrowUpRight size={16} />
        </Link>
      )}
    </>
  );
}
