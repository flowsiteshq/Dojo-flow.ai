import { useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { ArrowRight, MapPin } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Desk, Problem, Waiting } from "@/components/Commerce";

type School = {
  schoolName: string;
  timezone: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
};

function Workspace({
  userId,
  initial,
  after,
}: {
  userId: number;
  initial?: School | null;
  after: string;
}) {
  const [saved, setSaved] = useState(initial);
  const [review, setReview] = useState(!!initial);
  const save = trpc.onboarding.saveSchoolProfile.useMutation();
  const create = trpc.onboarding.createWorkspace.useMutation({
    onSuccess: () => {
      sessionStorage.removeItem("pendingUserId");
      window.location.replace(after);
    },
  });
  const zone =
    saved?.timezone ||
    Intl.DateTimeFormat().resolvedOptions().timeZone ||
    "UTC";
  const zones = new Set([
    zone,
    "UTC",
    ...(Intl.supportedValuesOf?.("timeZone") ?? [
      "America/New_York",
      "America/Chicago",
      "America/Denver",
      "America/Los_Angeles",
      "Europe/London",
    ]),
  ]);
  if (saved && review)
    return (
      <Desk
        title="Review your school"
        note="These details set up your first location. No payment will be taken."
      >
        <section className="dc-panel">
          <MapPin size={21} />
          <h2>{saved.schoolName}</h2>
          <p>
            {[saved.address, saved.city, saved.state, saved.zipCode]
              .filter(Boolean)
              .join(", ")}
          </p>
          <p>{saved.timezone}</p>
        </section>
        {create.isError && (
          <Problem text="We couldn’t create your workspace. Your school details are saved. Try again." />
        )}
        <button
          className="dc-btn primary"
          disabled={create.isPending}
          onClick={() => create.mutate({ userId })}
        >
          {create.isPending ? "Creating…" : "Create workspace"}{" "}
          <ArrowRight size={17} />
        </button>
        <button
          className="dc-btn"
          disabled={create.isPending}
          onClick={() => setReview(false)}
        >
          Edit details
        </button>
      </Desk>
    );
  return (
    <Desk
      title="Set up your school"
      note="Start with a name and time zone. You can add more locations later."
    >
      <form
        onSubmit={event => {
          event.preventDefault();
          const values = Object.fromEntries(
            new FormData(event.currentTarget)
          ) as unknown as School;
          save.mutate(
            { userId, ...values },
            {
              onSuccess: () => {
                setSaved(values);
                setReview(true);
              },
            }
          );
        }}
      >
        <label>
          School name
          <input
            name="schoolName"
            autoComplete="organization"
            maxLength={200}
            required
            pattern=".*\S.*"
            defaultValue={saved?.schoolName}
          />
        </label>
        <label>
          Time zone
          <select name="timezone" defaultValue={zone}>
            {[...zones].map(z => (
              <option key={z} value={z}>
                {z.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <label>
          Street address (optional)
          <input
            name="address"
            autoComplete="street-address"
            maxLength={500}
            defaultValue={saved?.address}
          />
        </label>
        <label>
          City (optional)
          <input
            name="city"
            autoComplete="address-level2"
            maxLength={100}
            defaultValue={saved?.city}
          />
        </label>
        <div className="dc-pair">
          <label>
            State or region (optional)
            <input
              name="state"
              maxLength={50}
              autoComplete="address-level1"
              defaultValue={saved?.state}
            />
          </label>
          <label>
            Postal code (optional)
            <input
              name="zipCode"
              maxLength={20}
              autoComplete="postal-code"
              defaultValue={saved?.zipCode}
            />
          </label>
        </div>
        {save.isError && (
          <Problem text="We couldn’t save these details. Check your school name and time zone, then retry." />
        )}
        <button className="dc-btn primary" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save and review"}{" "}
          <ArrowRight size={17} />
        </button>
      </form>
    </Desk>
  );
}

export default function OwnerOnboarding() {
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  const plan = Number(params.get("plan"));
  const after =
    Number.isSafeInteger(plan) && plan > 0 ? "/pricing?plan=" + plan : "/setup-wizard";
  const progress = trpc.onboarding.getProgress.useQuery(
    { userId: user?.id || 0 },
    { enabled: !!user && !user.activeOrgId, retry: false }
  );
  if (loading || progress.isLoading)
    return (
      <Desk title="Your school">
        <Waiting />
      </Desk>
    );
  if (!user)
    return (
      <Desk title="Sign in to continue">
        <Link className="dc-btn primary" to="/owner">
          Sign in
        </Link>
      </Desk>
    );
  if (user.activeOrgId || progress.data?.organizationId)
    return <Navigate replace to={after} />;
  if (progress.isError)
    return (
      <Desk title="Your school">
        <Problem
          text="Couldn’t load your school details."
          onRetry={() => progress.refetch()}
        />
      </Desk>
    );
  return (
    <Workspace
      key={user.id}
      userId={user.id}
      initial={progress.data?.schoolData}
      after={after}
    />
  );
}
