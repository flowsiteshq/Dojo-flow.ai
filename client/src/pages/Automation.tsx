import { Link } from "react-router-dom";
import { Plus, ChevronRight } from "lucide-react";
import { GrowthPage, Queue, QueryState, Empty } from "@/components/GrowthWorkspace";
import { trpc } from "@/lib/trpc";

export default function Automation() {
  const rules = trpc.automation.getAll.useQuery();
  const access = trpc.campaigns.overview.useQuery(),
    canManage = access.data && ["admin", "owner"].includes(access.data.role);
  return (
    <GrowthPage
      title="Follow-ups"
      action={
        canManage && (
          <Link className="gf-btn gf-primary" to="/automation/create">
            <Plus size={17} />
            New rule
          </Link>
        )
      }
    >
      <div className="gf-cols">
        <Queue />
        <section className="gf-card">
          <h2>New lead rules</h2>
          <p>Each active rule adds tasks for staff when an inquiry arrives. Nothing is sent to a lead automatically.</p>
          {!rules.data ? (
            <QueryState query={rules} label="rules" />
          ) : !rules.data.length ? (
            <Empty
              title="No rules yet"
              details={
                canManage ? "Start with a two-touch introduction." : "Ask a school administrator to add the first rule."
              }
              to={canManage ? "/automation/create" : undefined}
              label="Create a rule"
            />
          ) : (
            <div className="gf-list">
              {rules.data.map(rule => (
                <Link className="gf-line" key={rule.id} to={"/automation/" + rule.id}>
                  <div className="gf-flex">
                    <b>{rule.name}</b>
                    <span>{rule.steps.length} tasks</span>
                  </div>
                  <span className={rule.active ? "gf-good" : "gf-caption"}>{rule.active ? "Active" : "Paused"}</span>
                  <ChevronRight size={16} />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </GrowthPage>
  );
}
