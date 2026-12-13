import { Link, Navigate, useParams } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { Desk, Problem, Waiting } from "@/components/Commerce";

// Legacy location links must not silently open the wrong device at a site.
export function KioskLive() {
  const locationId = Number(useParams().locationId);
  const valid = Number.isSafeInteger(locationId) && locationId > 0;
  const list = trpc.kioskDevice.listByLocation.useQuery(
    { locationId },
    { enabled: valid, retry: false }
  );
  if (list.isLoading)
    return (
      <Desk title="Opening kiosk">
        <Waiting />
      </Desk>
    );
  if (!valid || list.isError)
    return (
      <Desk
        title="Open your kiosk"
        note="Open the device link provided by your school, or choose a kiosk from the studio."
      >
        <Link className="dc-btn primary" to="/kiosk-home">
          Enter kiosk code
        </Link>
        <Link className="dc-link" to="/kiosk-studio">
          Go to kiosk studio
        </Link>
      </Desk>
    );
  const active = list.data?.filter(d => d.isActive === 1 && d.enabled) || [];
  if (active.length === 1)
    return (
      <Navigate replace to={"/kiosk/" + encodeURIComponent(active[0].slug)} />
    );
  return (
    <Desk title={active.length ? "Choose a kiosk" : "No active kiosks"}>
      {active.map(d => (
        <Link
          key={d.id}
          to={"/kiosk/" + encodeURIComponent(d.slug)}
          className="dc-btn"
        >
          {d.name}
        </Link>
      ))}
      {!active.length && (
        <Problem text="Publish a kiosk for this location to get started." />
      )}
      <Link className="dc-link" to={"/kiosk-studio/" + locationId}>
        Manage kiosks
      </Link>
    </Desk>
  );
}
