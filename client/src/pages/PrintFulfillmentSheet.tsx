import { useSearchParams, Link } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { QueryState, SchoolWorkspace } from "./SchoolWorkspace";
import {
  fulfillmentLabels,
  type FulfillmentStatus,
} from "./MerchandiseFulfillmentContent";

export default function PrintFulfillmentSheet() {
  const [params] = useSearchParams();
  const raw = params.get("status") || "";
  const status: FulfillmentStatus = Object.keys(fulfillmentLabels).includes(raw)
    ? (raw as FulfillmentStatus)
    : "pending";
  const query = trpc.merchandise.getPendingFulfillments.useQuery({ status });
  return (
    <SchoolWorkspace
      title={fulfillmentLabels[status] + " merchandise"}
      description={
        "DojoFlow · " +
        new Date().toLocaleDateString() +
        " · " +
        (query.data?.length ?? "—") +
        " items"
      }
      actions={
        <>
          <Link className="school-btn" to="/operations">
            Back to queue
          </Link>
          <button
            className="school-btn primary"
            onClick={() => window.print()}
            disabled={!query.data?.length}
          >
            Print or save PDF
          </button>
        </>
      }
    >
      <style>
        {
          "@media print{@page{size:landscape;margin:12mm}.school-space .school-actions{display:none}.school-space{--sw-bg:white!important;--sw-fg:black!important;--sw-muted:#333!important}.school-bounds{padding:0}body,html,#root,.school-space,.school-space .school-table{height:auto!important;overflow:visible!important}.school-table tr{break-inside:avoid}.school-table :is(th,td){white-space:normal;text-align:left}}"
        }
      </style>
      <QueryState
        loading={query.isLoading}
        error={query.isError}
        retry={() => void query.refetch()}
        empty={!query.data?.length}
        message="No records to print"
      >
        <div className="school-table">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Program</th>
                <th>Item</th>
                <th>Size</th>
                <th>Assigned</th>
                <th>Handed out</th>
                <th>Confirmed</th>
                <th>Initials</th>
              </tr>
            </thead>
            <tbody>
              {query.data?.map(r => (
                <tr key={r.id}>
                  <td>{r.studentFullName}</td>
                  <td>{r.program}</td>
                  <td>{r.itemName}</td>
                  <td>{r.size}</td>
                  <td>{r.createdAt.slice(0, 10)}</td>
                  <td>{r.handedOutAt?.slice(0, 10)}</td>
                  <td>{r.confirmedAt?.slice(0, 10)}</td>
                  <td>________</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </QueryState>
    </SchoolWorkspace>
  );
}
