import { Link } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { QueryState, SchoolWorkspace } from "./SchoolWorkspace";

export default function AlertSettings() {
  const ready = trpc.merchandise.catalogReady.useQuery();
  const query = trpc.merchandise.getInventoryStatus.useQuery(undefined, {
    enabled: !!ready.data,
  });
  const items = query.data ?? [],
    low = items
      .filter(i => i.isLowStock || i.isOutOfStock)
      .sort((a, b) => Number(a.stockQuantity) - Number(b.stockQuantity));
  return (
    <SchoolWorkspace
      title="Stock watch"
      description="Items at or below their reorder threshold. No email or text notifications are sent."
      actions={
        <Link className="school-btn" to="/operations/merchandise/manage">
          Back to inventory
        </Link>
      }
    >
      <QueryState
        loading={ready.isLoading || query.isLoading}
        error={ready.isError || query.isError}
        retry={() => {
          if (ready.data) void query.refetch();
          else void ready.refetch();
        }}
        empty={!ready.data}
        message="Inventory needs school ownership setup"
      >
        <div className="school-metrics">
          <div>
            <span>Stock tracked</span>
            <strong>{items.filter(i => i.isTracked).length}</strong>
          </div>
          <div>
            <span>Low stock</span>
            <strong>{low.filter(i => !i.isOutOfStock).length}</strong>
          </div>
          <div>
            <span>Out of stock</span>
            <strong>{low.filter(i => i.isOutOfStock).length}</strong>
          </div>
          <div>
            <span>Not tracked</span>
            <strong>{items.filter(i => !i.isTracked).length}</strong>
          </div>
        </div>
        <QueryState empty={!low.length} message="No stock alerts">
          <article className="school-panel">
            <div className="school-list">
              {low.map(i => (
                <div className="school-row" key={i.id}>
                  <h3>{i.name}</h3>
                  <div className="school-line">
                    <span className="school-muted">
                      Threshold: {i.lowStockThreshold ?? "Not set"}
                    </span>
                    <span className="school-pill active">
                      {i.stockQuantity} left
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </article>
        </QueryState>
      </QueryState>
    </SchoolWorkspace>
  );
}
