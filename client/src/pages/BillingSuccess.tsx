import { useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Desk, Problem, Waiting } from "@/components/Commerce";
import { trpc } from "@/lib/trpc";

export default function BillingSuccess() {
  const [params] = useSearchParams();
  const id = params.get("session_id") || "";
  const checked = useRef("");
  const utils = trpc.useUtils();
  const verify = trpc.subscription.verifyCheckoutSession.useMutation({
    retry: false,
    onSuccess: data => {
      if (data.success) {
        void utils.subscription.invalidate();
        void utils.credits.getBalance.invalidate();
      }
    },
  });
  const { mutate } = verify;
  useEffect(() => {
    if (id.startsWith("cs_") && id !== checked.current) {
      checked.current = id;
      mutate({ sessionId: id });
    }
  }, [id, mutate]);
  const current = verify.variables?.sessionId === id;
  const done = current && verify.data?.success;
  return (
    <Desk
      title={
        done
          ? verify.data?.trial
            ? "Trial active"
            : "Subscription active"
          : "Confirm checkout"
      }
    >
      {!id.startsWith("cs_") ? (
        <Problem text="No checkout reference was provided." />
      ) : !current || verify.isPending ? (
        <Waiting text="Checking with Stripe…" />
      ) : done ? (
        <p>Your school’s subscription is ready.</p>
      ) : (
        <Problem
          text={
            verify.isError
              ? "We couldn’t verify this checkout. Sign in to the correct school or contact support before trying another payment."
              : "Checkout is complete. We’re waiting for subscription activation. Check again before making another payment."
          }
          onRetry={() => mutate({ sessionId: id })}
        />
      )}
      <Link className="dc-btn primary" to="/subscription">
        View subscription
      </Link>
      <Link className="dc-link" to="/kai">
        Return to dashboard
      </Link>
    </Desk>
  );
}
