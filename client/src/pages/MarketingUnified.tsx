import { Link } from "react-router-dom";
import { ArrowRight, Link2, Plus } from "lucide-react";
import { GrowthPage, Queue, QueryState, Empty } from "@/components/GrowthWorkspace";
import { trpc } from "@/lib/trpc";

function Distribution({ title, items, empty }: { title: string; items: [string, number][]; empty: string }) {
  const sorted = [...items].sort((a, b) => b[1] - a[1]);
  const max = sorted[0]?.[1] || 1;
  return (
    <section className="gf-card">
      <h2>{title}</h2>
      {!sorted.length ? (
        <Empty title={empty} />
      ) : (
        <div className="gf-chart">
          {sorted.slice(0, 7).map(([name, n]) => (
            <div key={name}>
              <div className="gf-between">
                <span>{name}</span>
                <b>{n.toLocaleString()}</b>
              </div>
              <div className="gf-track" aria-hidden="true">
                <i style={{ width: (n / max) * 100 + "%" }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
export default function Marketing() {
  const overview = trpc.campaigns.overview.useQuery(),
    messages = trpc.conversations.getAll.useQuery();
  const data = overview.data;
  const sources = new Map<string, number>(),
    statuses = new Map<string, number>();
  for (const item of data?.channels || []) {
    const src = item.source?.trim() || "Unspecified";
    sources.set(src, (sources.get(src) || 0) + item.count);
    statuses.set(item.status, (statuses.get(item.status) || 0) + item.count);
  }
  const total = [...sources.values()].reduce((x, y) => x + y, 0),
    won = statuses.get("Enrolled") || 0;
  return (
    <GrowthPage
      title="Marketing"
      action={
        <div className="gf-row">
          <Link className="gf-btn" to="/settings/communication#links">
            <Link2 size={17} />
            Inquiry links
          </Link>
          <Link className="gf-btn gf-primary" to="/campaigns/create">
            <Plus size={17} />
            New campaign
          </Link>
        </div>
      }
    >
      {!data ? (
        <QueryState query={overview} label="school activity" />
      ) : (
        <>
          <div className="gf-metrics">
            <Link className="gf-stat" to="/leads">
              All leads<b>{total.toLocaleString()}</b>
            </Link>
            <Link className="gf-stat" to="/leads">
              New inquiries<b>{(statuses.get("New Lead") || 0).toLocaleString()}</b>
            </Link>
            <Link className="gf-stat" to="/leads">
              Leads marked enrolled<b>{total ? Math.round((won / total) * 100) + "%" : "—"}</b>
              <small>
                {won} of {total} lead records
              </small>
            </Link>
            <Link className="gf-stat" to="/conversations">
              Unread member messages
              <b>{messages.data ? messages.data.reduce((sum, x) => sum + Number(x.unread), 0) : "—"}</b>
              {messages.isError && <small>Open inbox to retry</small>}
            </Link>
          </div>
          <div className="gf-cols">
            <div className="gf-stack">
              <Queue summary />
              <Distribution title="Leads by source" items={[...sources]} empty="No lead sources recorded yet" />
            </div>
            <div className="gf-stack">
              <Distribution title="Lead stages" items={[...statuses]} empty="No lead records yet" />
              <Distribution
                title="Active students by program"
                items={data.programs.map(p => [p.name || "No program", p.count])}
                empty="No active students"
              />
              <Distribution
                title="Top student ZIP codes"
                items={data.areas.filter(a => a.zip).map(a => [a.zip!, a.count])}
                empty="No ZIP codes recorded"
              />
            </div>
          </div>
          <div className="gf-row">
            <Link className="gf-more" to="/leads?action=add">
              Add a lead <ArrowRight size={16} />
            </Link>
            <Link className="gf-more" to="/reports">
              School reports <ArrowRight size={16} />
            </Link>
          </div>
        </>
      )}
    </GrowthPage>
  );
}
