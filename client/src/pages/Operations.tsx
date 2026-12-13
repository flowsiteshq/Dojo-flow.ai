import { Link, NavLink, useLocation } from "react-router-dom";
import WaiverRegister from "./WaiverRegister";
import {
  CalendarDays,
  ClipboardList,
  FileCheck2,
  Package,
  Users,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { QueryState, SchoolWorkspace } from "./SchoolWorkspace";
import MerchandiseFulfillmentContent from "./MerchandiseFulfillmentContent";
import MerchandiseManagementContent from "./MerchandiseManagementContent";

export default function Operations() {
  const location = useLocation();
  const inventory = location.pathname.endsWith("/manage");
  const waivers =
    !inventory &&
    new URLSearchParams(location.search).get("view") === "waivers";
  const ready = trpc.merchandise.catalogReady.useQuery(undefined, {
    enabled: inventory,
  });
  return (
    <SchoolWorkspace
      title="Operations"
      description="Student pickups, stock levels and waiver records."
      actions={
        <>
          <Link to="/events" className="school-btn">
            <CalendarDays size={16} />
            Events
          </Link>
          <Link to="/reports?view=attendance" className="school-btn">
            <Users size={16} />
            Follow-up
          </Link>
        </>
      }
    >
      <div className="school-toolbar">
        <nav className="school-tabs school-ops-tabs" aria-label="Operations">
          <NavLink
            to="/operations/merchandise"
            end
            aria-current={inventory || waivers ? undefined : "page"}
            className={() => (inventory || waivers ? "" : "school-chosen")}
          >
            <ClipboardList size={16} />
            Fulfillment
          </NavLink>
          <NavLink to="/operations/merchandise/manage">
            <Package size={16} />
            Inventory
          </NavLink>
          <Link
            to="/operations?view=waivers"
            aria-current={waivers ? "page" : undefined}
          >
            <FileCheck2 size={16} />
            Waivers
          </Link>
        </nav>
      </div>
      {waivers ? (
        <WaiverRegister />
      ) : inventory ? (
        <QueryState
          loading={ready.isLoading}
          error={ready.isError}
          retry={() => void ready.refetch()}
          empty={!ready.data}
          message="Inventory needs school ownership setup"
          action={
            <>
              <p className="school-muted">
                Ask your administrator to link inventory to this school.
                Existing pickups are still available.
              </p>
              <div className="school-line">
                <Link className="school-btn" to="/operations">
                  View pickups
                </Link>
                <button
                  className="school-btn"
                  onClick={() => void ready.refetch()}
                >
                  Check again
                </button>
              </div>
            </>
          }
        >
          <MerchandiseManagementContent />
        </QueryState>
      ) : (
        <MerchandiseFulfillmentContent />
      )}
    </SchoolWorkspace>
  );
}
