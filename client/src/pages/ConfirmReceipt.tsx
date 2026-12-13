import { useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle2, PackageCheck } from "lucide-react";
import { trpc } from "@/lib/trpc";
import "./SchoolWorkspace.css";

export default function ConfirmReceipt() {
  const { token = "" } = useParams<{ token: string }>();
  const [reason, setReason] = useState(""),
    [issue, setIssue] = useState(false),
    [error, setError] = useState("");
  const confirm = trpc.merchandise.confirmReceipt.useMutation(),
    dispute = trpc.merchandise.markDisputed.useMutation();
  const busy = confirm.isPending || dispute.isPending,
    done = confirm.isSuccess || dispute.isSuccess;
  const submit = async () => {
    if (busy || done) return;
    setError("");
    try {
      if (issue) await dispute.mutateAsync({ token, reason: reason.trim() });
      else await confirm.mutateAsync({ token });
    } catch {
      setError(
        "Could not save this response. The link may be expired or already used. Please contact the school."
      );
    }
  };
  return (
    <main
      data-school-theme="light"
      className="school-space"
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: 18,
      }}
    >
      <section
        className="school-panel school-dialog"
        style={{ width: "min(100%,460px)", padding: "clamp(22px,5vw,38px)" }}
      >
        <img width={129} height={43} alt="DojoFlow" src="/logo-dark.png" />
        {done ? (
          <>
            <CheckCircle2 size={30} />
            <h2>
              {dispute.isSuccess ? "Issue reported" : "Receipt confirmed"}
            </h2>
            <p>Your response has been recorded. You can close this page.</p>
          </>
        ) : !/^[0-9a-f]{64}$/.test(token) ? (
          <p role="alert">
            Invalid receipt link. Ask the school to check the link.
          </p>
        ) : (
          <>
            <PackageCheck className="school-hot" size={30} />
            <h2>
              {issue ? "Report a pickup issue" : "Did you receive your item?"}
            </h2>
            <p className="school-muted">
              Only respond to the pickup link your school sent you. This link
              can be used once.
            </p>
            {issue && (
              <label>
                What went wrong?
                <textarea
                  value={reason}
                  rows={4}
                  maxLength={2000}
                  onChange={e => setReason(e.target.value)}
                  placeholder="Describe the missing or incorrect item"
                />
              </label>
            )}
            {error && (
              <p className="school-error" role="alert">
                {error}
              </p>
            )}
            <button
              className="school-btn primary"
              disabled={busy || (issue && !reason.trim())}
              onClick={submit}
            >
              {busy ? "Saving…" : issue ? "Report issue" : "Yes, I received it"}
            </button>
            <button
              className="school-btn"
              disabled={busy}
              onClick={() => setIssue(!issue)}
            >
              {issue ? "Go back" : "Report a problem"}
            </button>
          </>
        )}
      </section>
    </main>
  );
}
