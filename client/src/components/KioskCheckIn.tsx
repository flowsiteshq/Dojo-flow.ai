import { Link, useParams } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Desk, Waiting, Problem } from "./Commerce";
import { useKioskTimeout } from "./FrontDeskRequest";

export default function KioskCheckIn() {
  const { locationSlug: slug = "" } = useParams();
  const site = trpc.kioskDevice.getBySlug.useQuery({ slug }, { retry: false });
  const checkin = trpc.kiosk.checkInStudent.useMutation({
    retry: false,
    gcTime: 0,
  });
  const back = "/kiosk/" + encodeURIComponent(slug);
  useKioskTimeout(slug, checkin.isSuccess);
  if (site.isLoading)
    return (
      <Desk title="Check in">
        <Waiting />
      </Desk>
    );
  if (!site.data)
    return (
      <Desk title="Kiosk unavailable">
        <Problem
          text="Ask the front desk for help."
          onRetry={() => site.refetch()}
        />
      </Desk>
    );
  if (checkin.data?.success)
    return (
      <Desk
        title="You’re checked in"
        brand={site.data.name}
        note="Front desk visit recorded. Confirm your class with your instructor."
      >
        <CheckCircle2 size={36} />
        <Link className="dc-btn primary" replace to={back}>
          Done
        </Link>
      </Desk>
    );
  return (
    <Desk
      title="Check in"
      brand={site.data.name}
      back={back}
      note="Record a front desk visit using the student or guardian phone on file."
    >
      <form
        autoComplete="off"
        onSubmit={event => {
          event.preventDefault();
          if (checkin.isPending) return;
          const data = new FormData(event.currentTarget);
          checkin.mutate({
            slug,
            firstName: String(data.get("firstName")).trim(),
            phone: String(data.get("phone")).trim(),
          });
        }}
      >
        <label>
          Student’s first name
          <input
            name="firstName"
            autoCapitalize="words"
            maxLength={100}
            required
          />
        </label>
        <label>
          Phone number
          <input
            name="phone"
            type="tel"
            inputMode="tel"
            maxLength={24}
            minLength={8}
            pattern="[+() .0-9\-]+"
            required
          />
        </label>
        {checkin.isError && (
          <Problem
            text={
              checkin.error.data?.code === "TOO_MANY_REQUESTS"
                ? "Please wait a minute or ask the front desk."
                : "We couldn’t confirm your visit. Check the details or ask the front desk."
            }
          />
        )}
        <button disabled={checkin.isPending} className="dc-btn primary">
          {checkin.isPending ? "Checking in…" : "Check in"}
        </button>
      </form>
    </Desk>
  );
}
