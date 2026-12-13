import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Check } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { PublicFrame, signupPath } from "./PublicFrame";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
});
const allSizes = { students: "", locations: "", credits: "" };

function planFeatures(raw: string): string[] {
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list)
      ? list.filter(item => typeof item === "string" && item.trim())
      : [];
  } catch {
    return [];
  }
}

export function Pricing() {
  const [params] = useSearchParams();
  const [requirements, setRequirements] = useState(allSizes);
  const [failure, setFailure] = useState<number | null>(null);
  const account = trpc.auth.getCurrentUser.useQuery(undefined, {
    retry: false,
  });
  const user = account.data;
  const orgId = user?.activeOrgId;
  const active = user?.organizations.find(org => org.id === orgId);
  const canBill =
    !!orgId &&
    !!active &&
    (user?.organizationRole === "owner" || user?.organizationRole === "admin");
  const plans = trpc.subscription.getPlans.useQuery(undefined, {
    retry: false,
  });
  const subscription = trpc.subscription.getCurrentSubscription.useQuery(
    { organizationId: orgId ?? 0 },
    { enabled: canBill, retry: false }
  );
  const checkout = trpc.subscription.createCheckoutSession.useMutation({
    onSuccess: (result, variables) => {
      try {
        const url = new URL(result.url ?? "");
        if (
          url.origin === "https://checkout.stripe.com" &&
          !url.username &&
          !url.password
        ) {
          window.location.assign(url.href);
          return;
        }
      } catch {
        /* Missing or malformed session URL; stay on the plans page. */
      }
      setFailure(variables.planId);
    },
    onError: (_error, variables) => setFailure(variables.planId),
  });
  const chosen = Number(params.get("plan"));
  const selected = plans.data?.find(plan => plan.id === chosen);
  const options = (plans.data ?? []).filter(
    plan =>
      (plan.maxStudents === 999999 ||
        plan.maxStudents >= Number(requirements.students)) &&
      (plan.maxLocations === 999 ||
        plan.maxLocations >= Number(requirements.locations)) &&
      plan.monthlyCredits >= Number(requirements.credits)
  );
  const existing = !!subscription.data?.stripeSubscriptionId;
  const loadError =
    plans.isError || account.isError || (canBill && subscription.isError);

  return (
    <PublicFrame title="Plans & pricing">
      <div className="dfw-width dfw-section dfw-pricing">
        <h1>Find a plan for your school</h1>
        <p className="dfw-intro">
          Compare monthly pricing in USD, student capacity and included Kai
          credits.
        </p>
        {user && (
          <div className="dfw-context">
            {active ? (
              <span>
                Workspace: <strong>{active.name}</strong>
              </span>
            ) : (
              <span>No active workspace</span>
            )}
            <Link
              to={
                "/select-organization" +
                (selected ? "?plan=" + selected.id : "")
              }
            >
              Choose workspace
            </Link>
            {active && !canBill && (
              <span>Only owners and admins can manage billing.</span>
            )}
            {existing && <Link to="/subscription">Manage subscription</Link>}
          </div>
        )}
        {loadError ? (
          <div className="dfw-state">
            <p role="alert">
              We couldn’t verify pricing or your account. Please try again
              before choosing a plan.
            </p>
            <button
              className="dfw-btn"
              onClick={() => {
                if (plans.isError) plans.refetch();
                if (account.isError) account.refetch();
                if (canBill && subscription.isError) subscription.refetch();
              }}
            >
              Try again
            </button>
          </div>
        ) : plans.isLoading ||
          account.isLoading ||
          (canBill && subscription.isLoading) ? (
          <p className="dfw-state" role="status">
            Loading plans…
          </p>
        ) : !plans.data?.length ? (
          <p className="dfw-state" role="status">
            No plans are currently listed. Contact sales for pricing.
          </p>
        ) : (
          <>
            <fieldset className="dfw-filters">
              <legend>Filter by minimum requirements</legend>
              {(["students", "locations", "credits"] as const).map(key => (
                <label key={key}>
                  {key === "students"
                    ? "Students"
                    : key === "locations"
                      ? "Locations"
                      : "Kai credits per month"}
                  <input
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={requirements[key]}
                    placeholder="Any"
                    onChange={event =>
                      setRequirements({
                        ...requirements,
                        [key]: event.target.value,
                      })
                    }
                  />
                </label>
              ))}
              <button
                className="dfw-text"
                onClick={() => setRequirements(allSizes)}
              >
                Clear filters
              </button>
            </fieldset>
            <p className="dfw-match" role="status">
              {options.length
                ? options.length + (options.length === 1 ? " plan" : " plans")
                : "No plans match. Adjust your requirements or contact sales."}
              {selected && options.includes(selected)
                ? " · Selected: " + selected.name
                : ""}
            </p>
            <div className="dfw-plans">
              {options.map(plan => {
                const features = planFeatures(plan.features);
                const selectedPlan = selected?.id === plan.id;
                const busy =
                  checkout.isPending && checkout.variables?.planId === plan.id;
                return (
                  <article
                    key={plan.id}
                    className={selectedPlan ? "dfw-chosen" : ""}
                  >
                    <h2>{plan.name}</h2>
                    <p className="dfw-price">
                      {plan.monthlyPrice > 0 ? (
                        <>
                          {currency.format(plan.monthlyPrice / 100)}{" "}
                          <small>/ month</small>
                        </>
                      ) : (
                        "Contact sales"
                      )}
                    </p>
                    <ul>
                      <li>
                        <Check size={17} />
                        {plan.maxStudents === 999999
                          ? "Unlimited"
                          : "Up to " + plan.maxStudents.toLocaleString()}{" "}
                        students
                      </li>
                      <li>
                        <Check size={17} />
                        {plan.maxLocations === 999
                          ? "Unlimited"
                          : plan.maxLocations.toLocaleString()}{" "}
                        {plan.maxLocations === 1 ? "location" : "locations"}
                      </li>
                      <li>
                        <Check size={17} />
                        {plan.monthlyCredits.toLocaleString()} Kai credits /
                        month
                      </li>
                    </ul>
                    {features.length > 0 && (
                      <details>
                        <summary>Included features</summary>
                        <ul>
                          {features.map((feature, i) => (
                            <li key={i}>{feature}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                    <div className="dfw-plan-action">
                      {failure === plan.id && (
                        <p role="alert" className="dfw-error">
                          Checkout couldn’t open. Try again or contact sales.
                        </p>
                      )}
                      {plan.monthlyPrice <= 0 ? (
                        <a
                          className="dfw-btn dfw-quiet"
                          href={
                            "mailto:sales@dojoflow.com?subject=" +
                            encodeURIComponent(plan.name + " plan")
                          }
                        >
                          Contact sales
                        </a>
                      ) : !user ? (
                        <Link
                          className="dfw-btn"
                          to={signupPath + "&plan=" + plan.id}
                        >
                          Choose {plan.name} <ArrowRight size={16} />
                        </Link>
                      ) : !active ? (
                        <Link
                          className="dfw-btn"
                          to={"/select-organization?plan=" + plan.id}
                        >
                          Choose workspace
                        </Link>
                      ) : existing ? (
                        <Link className="dfw-btn dfw-quiet" to="/subscription">
                          {subscription.data?.planId === plan.id
                            ? "Manage current plan"
                            : "Review subscription"}
                        </Link>
                      ) : (
                        canBill && (
                          <button
                            className="dfw-btn"
                            disabled={checkout.isPending}
                            onClick={() => {
                              if (!orgId || existing || checkout.isPending)
                                return;
                              setFailure(null);
                              checkout.mutate({
                                organizationId: orgId,
                                planId: plan.id,
                              });
                            }}
                          >
                            {busy
                              ? "Opening checkout…"
                              : "Review " + plan.name + " at checkout"}
                          </button>
                        )
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
        <p className="dfw-sales">
          Questions about a plan?{" "}
          <a href="mailto:sales@dojoflow.com?subject=DojoFlow%20plans">
            Email sales@dojoflow.com
          </a>
        </p>
      </div>
    </PublicFrame>
  );
}

export default Pricing;
