import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { trpc } from "@/lib/trpc";

// Returning from Stripe is not proof that the customer changed anything.
export function BillingReturnHandler() {
  const [params, setParams] = useSearchParams();
  const utils = trpc.useUtils();
  useEffect(() => {
    if (params.get("billing") !== "return") return;
    void utils.subscription.invalidate();
    void utils.credits.getBalance.invalidate();
    const next = new URLSearchParams(params);
    next.delete("billing");
    setParams(next, { replace: true });
  }, [params, setParams, utils]);
  return null;
}
