import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Plus } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { GrowthPage, Empty, QueryState, dateText } from "@/components/GrowthWorkspace";
export default function Campaigns() {
  const query = trpc.campaigns.getAll.useQuery(),
    [filter, setFilter] = useState(""),
    [q, setQ] = useState("");
  const rows = query.data?.filter(
    c =>
      (!filter || filter === c.state) &&
      [c.name, c.subject, c.message].join(" ").toLowerCase().includes(q.trim().toLowerCase())
  );
  return (
    <GrowthPage
      title="Campaigns"
      action={
        <Link className="gf-btn gf-primary" to="/campaigns/create">
          <Plus size={16} />
          New campaign
        </Link>
      }
    >
      <section className="gf-card">
        <div className="gf-pair">
          <label>
            Find campaign
            <input
              type="search"
              placeholder="Search names and messages"
              value={q}
              onChange={e => setQ(e.target.value)}
            />
          </label>
          <label>
            Publication status
            <select value={filter} onChange={e => setFilter(e.target.value)}>
              <option value="">All</option>
              <option value="draft">Drafts</option>
              <option value="published">Published to portal</option>
            </select>
          </label>
        </div>
        {!rows ? (
          <QueryState query={query} label="campaigns" />
        ) : !query.data?.length ? (
          <Empty
            title="Create your first campaign"
            details="Publish a member announcement or prepare copy for an email or text."
            to="/campaigns/create"
            label="Write a message"
          />
        ) : !rows.length ? (
          <Empty title="No matching campaigns" details="Try another search or change the status filter." />
        ) : (
          <div className="gf-list">
            {rows.map(c => (
              <Link key={c.id} className="gf-line" to={"/campaigns/" + c.id}>
                <div className="gf-flex">
                  <b>{c.name}</b>
                  <span>
                    {c.channel === "portal" ? "Member portal" : c.channel === "sms" ? "SMS" : "Email"} ·{" "}
                    {c.program || c.audience}
                    {c.state === "published" ? " · " + c.recipients + " posted" : ""}
                  </span>
                </div>
                <small>{dateText(c.updatedAt)}</small>
                <span className={c.state === "published" ? "gf-good" : "gf-caption"}>
                  {c.state === "published" ? "Published" : "Draft"}
                </span>
                <ArrowUpRight size={17} />
              </Link>
            ))}
          </div>
        )}
      </section>
    </GrowthPage>
  );
}
