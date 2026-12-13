import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Columns3,
  Orbit,
  Plus,
  Search,
  Settings,
  List,
  ArrowUpRight,
} from "lucide-react";
import { toast } from "sonner";
import { useTheme } from "@/contexts/ThemeContext";
import { trpc } from "@/lib/trpc";
import ManagementLayout from "@/components/ManagementLayout";
import LeadOrbit from "@/components/LeadOrbit";
import type { EngagementCount } from "@/components/leadOrbitModel";
import LeadDrawer, { LeadEditor, StageSelect } from "@/components/LeadDrawer";
import LeadSourceSettings from "@/components/LeadSourceSettings";
import {
  displayName,
  filterLeads,
  followUp,
  pipelineStages,
  stages,
  type Lead,
  type Stage,
  type LeadFilter,
} from "@/components/leadPipelineModel";
import { studentDate } from "@/components/studentRosterModel";
import "@/components/AcademyWorkspace.css";

type View = "orbit" | "board" | "list";
const filters: Record<LeadFilter, string> = {
  all: "All leads",
  open: "Open",
  due: "Due now",
  upcoming: "Upcoming",
  trial: "Trials",
  enrolled: "Enrolled",
};
function FollowUpDate({ lead }: { lead: Lead }) {
  if (lead.trial)
    return (
      <span className="ac-due">
        Trial ·{" "}
        {new Date(lead.trial.startsAt).toLocaleString(undefined, {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })}
      </span>
    );
  const status = followUp(lead);
  if (!status) return null;
  return (
    <span className="ac-due" data-due={status}>
      {status === "Upcoming" ? "Follow up" : status}
      {status !== "Today" && lead.next_follow_up
        ? " · " + studentDate(lead.next_follow_up + "T12:00:00")
        : ""}
    </span>
  );
}

export default function Leads() {
  const { theme } = useTheme(),
    utils = trpc.useUtils(),
    [params, setParams] = useSearchParams();
  const [view, setView] = useState<View>("orbit"),
    [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LeadFilter>("all"),
    [sort, setSort] = useState("updated");
  const [panel, setPanel] = useState<
    "add" | "edit" | "settings" | "details" | null
  >(null);
  const [selected, setSelected] = useState(0),
    [drag, setDrag] = useState(0);
  const pipeline = trpc.leads.getByStatus.useQuery();
  const activity = trpc.leads.getOrbitEngagements.useQuery(undefined, {
    enabled: view === "orbit",
    refetchInterval: 30000,
  });
  const appointments = trpc.leads.trialAppointments.useQuery(undefined, {
    refetchInterval: 60000,
  });
  const all = useMemo(() => {
    const byId = new Map(appointments.data?.map(item => [item.leadId, item]));
    return (Object.values(pipeline.data || {}).flat() as Lead[]).map(lead => ({
      ...lead,
      trial: byId.get(lead.id),
    }));
  }, [pipeline.data, appointments.data]);
  const active = all.find(lead => lead.id === selected);
  const open = (id: number) => {
    setSelected(id);
    setPanel("details");
  };
  const add = () => setPanel("add");
  const close = () => setPanel(null);
  const stage = trpc.leads.updateStatus.useMutation({
    onSuccess: (_, input) => {
      void utils.leads.invalidate();
      void utils.workspace.invalidate();
      toast.success("Moved to " + pipelineStages[input.status as Stage]);
    },
    onError: err => toast.error(err.message),
  });
  function move(id: number, target: Stage) {
    const lead = all.find(item => item.id === id);
    if (lead && lead.status !== target && !stage.isPending)
      stage.mutate({ id, status: target });
  }
  const due = useMemo(() => filterLeads(all, "", "due").length, [all]);
  const visible = useMemo(
    () =>
      filterLeads(all, query, view === "orbit" ? "all" : filter).sort(
        (a, b) => {
          if (sort === "trial")
            return (a.trial?.startsAt || "9999").localeCompare(
              b.trial?.startsAt || "9999"
            );
          if (sort === "name")
            return displayName(a).localeCompare(displayName(b));
          if (sort === "score") return b.lead_score - a.lead_score;
          if (sort === "due")
            return (a.next_follow_up || "9999").localeCompare(
              b.next_follow_up || "9999"
            );
          return String(b.updated_at).localeCompare(String(a.updated_at));
        }
      ),
    [all, filter, query, sort, view]
  );
  const orbit = useMemo(() => {
    const counts = new Map<number, EngagementCount[]>();
    for (const event of activity.data || []) {
      const existing = counts.get(event.leadId) || [];
      existing.push({ type: event.type, count: Number(event.count) });
      counts.set(event.leadId, existing);
    }
    return visible.map(lead => ({
      ...lead,
      engagementCounts: counts.get(lead.id) || [],
    }));
  }, [visible, activity.data]);
  useEffect(() => {
    if (params.get("action") === "add") add();
    else if (params.has("leadId") && pipeline.data) {
      const id = Number(params.get("leadId"));
      if (all.some(lead => lead.id === id)) open(id);
      else toast.error("Lead not found in this school.");
    } else if (params.get("filter") === "due") {
      setView("list");
      setFilter("due");
      setSort("due");
    } else return;
    setParams({}, { replace: true });
  }, [params, setParams, pipeline.data, all]);
  const views = (
    <div
      role="group"
      aria-label="Lead view"
      className={view === "orbit" ? "df-orbit-view-switch" : "ac-segment"}
    >
      <button
        aria-pressed={view === "orbit"}
        onClick={() => setView("orbit")}
        className={view === "orbit" ? "df-orbit-mode" : ""}
      >
        <Orbit size={15} />
        Orbit
      </button>
      <button aria-pressed={view === "board"} onClick={() => setView("board")}>
        <Columns3 size={15} />
        Board
      </button>
      <button aria-pressed={view === "list"} onClick={() => setView("list")}>
        <List size={15} />
        List
      </button>
    </div>
  );
  const search = (
    <input
      type="search"
      value={query}
      placeholder="Search leads…"
      aria-label="Search leads"
      onChange={e => setQuery(e.target.value)}
    />
  );
  const actions = (
    <>
      <button
        type="button"
        className="df-student-secondary"
        onClick={() => setPanel("settings")}
        aria-label="Manage lead sources"
        title="Manage lead sources"
      >
        <Settings size={16} />
      </button>
      <button
        type="button"
        className={view === "orbit" ? "df-orbit-add" : "df-student-primary"}
        data-tutorial-id="add-lead-btn"
        onClick={add}
      >
        <Plus size={16} />
        Add lead
      </button>
    </>
  );
  const feedback = pipeline.isError ? (
    <div className="ac-error" role="alert">
      Unable to load leads.{" "}
      <button className="ac-link" onClick={() => void pipeline.refetch()}>
        Retry
      </button>
    </div>
  ) : pipeline.isLoading ? (
    <div className="ac-panel" role="status">
      Loading leads…
    </div>
  ) : all.length && !visible.length ? (
    <div className="ac-panel">
      <h2>No matching leads</h2>
      <button
        className="df-student-secondary"
        onClick={() => {
          setFilter("all");
          setQuery("");
        }}
      >
        Clear filters
      </button>
    </div>
  ) : null;
  return (
    <ManagementLayout>
      {view === "orbit" ? (
        <div className="df-orbit-page" data-student-theme={theme}>
          <header className="df-orbit-toolbar">
            <h1 className="df-orbit-toolbar-title">
              <Orbit size={23} />
              Lead Orbit
            </h1>
            <div className="df-orbit-toolbar-actions">
              <div className="df-orbit-toolbar-search">
                <Search size={16} />
                {search}
              </div>
              {!!due && (
                <button
                  onClick={() => {
                    setQuery("");
                    setFilter("due");
                    setSort("due");
                    setView("list");
                  }}
                >
                  {due} due
                </button>
              )}
              {actions}
              {views}
            </div>
          </header>
          {feedback || (
            <LeadOrbit
              suspended={!!panel}
              leads={orbit}
              activityUnavailable={activity.isError}
              onLeadClick={lead => open(lead.id)}
              onAddLead={add}
            />
          )}
        </div>
      ) : (
        <section
          className="df-student-workspace ac-leads"
          data-student-theme={theme}
        >
          <div className="df-student-shell">
            <header className="ac-wrap ac-between">
              <h1>Lead pipeline</h1>
              <div className="ac-wrap">
                {views}
                {actions}
              </div>
            </header>
            <div className="ac-panel">
              {appointments.isError && (
                <div role="alert" className="ac-error">
                  Trial appointments unavailable.{" "}
                  <button
                    className="ac-link"
                    onClick={() => void appointments.refetch()}
                  >
                    Retry
                  </button>
                </div>
              )}
              <div className="ac-pipeline-filters">
                {(Object.keys(filters) as LeadFilter[]).map(key => (
                  <button
                    key={key}
                    disabled={key === "trial" && !appointments.isSuccess}
                    aria-pressed={filter === key}
                    onClick={() => {
                      setFilter(key);
                      if (key === "trial") setSort("trial");
                      if (key === "upcoming" || key === "due") setSort("due");
                    }}
                  >
                    {filters[key]}
                    <strong>
                      {pipeline.isSuccess &&
                      (key !== "trial" || appointments.isSuccess)
                        ? filterLeads(all, "", key).length
                        : "—"}
                    </strong>
                  </button>
                ))}
              </div>
              <div className="ac-wrap ac-between">
                <div className="ac-pipeline-search">
                  {search}
                  <select
                    aria-label="Sort leads"
                    value={sort}
                    onChange={e => setSort(e.target.value)}
                  >
                    <option value="updated">Recently updated</option>
                    <option value="trial">Trial date</option>
                    <option value="due">Follow-up date</option>
                    <option value="name">Name A–Z</option>
                    <option value="score">Highest score</option>
                  </select>
                </div>
                <Link className="ac-link" to="/settings/communication#links">
                  Inquiry and referral links →
                </Link>
              </div>
            </div>
            {feedback ||
              (!all.length ? (
                <div className="ac-panel">
                  <h2>No leads yet</h2>
                  <button className="df-student-primary" onClick={add}>
                    Add first lead
                  </button>
                </div>
              ) : view === "list" ? (
                <section className="ac-panel">
                  {visible.map(lead => (
                    <article key={lead.id} className="ac-record ac-lead-line">
                      <button
                        className="ac-lead-name"
                        onClick={() => open(lead.id)}
                      >
                        <b>{displayName(lead)}</b>
                        <small>
                          {lead.email || lead.phone || "No contact details"}
                        </small>
                      </button>
                      <div>
                        <b>{lead.interested_program || "—"}</b>
                        <small>{lead.source || "Source not recorded"}</small>
                      </div>
                      <div>
                        <FollowUpDate lead={lead} />
                      </div>
                      <StageSelect
                        lead={lead}
                        busy={stage.isPending}
                        change={move}
                      />
                      <button
                        className="df-student-secondary"
                        onClick={() => open(lead.id)}
                        aria-label={"View " + displayName(lead)}
                      >
                        Open
                        <ArrowUpRight size={15} />
                      </button>
                    </article>
                  ))}
                </section>
              ) : (
                <div
                  className="ac-board"
                  role="region"
                  aria-label="Lead pipeline stages"
                  tabIndex={0}
                >
                  {stages.map(status => {
                    const group = visible.filter(
                      lead => lead.status === status
                    );
                    return (
                      <section
                        key={status}
                        onDragOver={event => {
                          if (drag) event.preventDefault();
                        }}
                        onDrop={event => {
                          event.preventDefault();
                          move(drag, status);
                          setDrag(0);
                        }}
                      >
                        <header>
                          <h2>{pipelineStages[status]}</h2>
                          <b>{group.length}</b>
                        </header>
                        {!group.length && <small>Drop a lead here</small>}
                        {group.map(lead => (
                          <article
                            className="ac-panel"
                            key={lead.id}
                            draggable
                            onDragStart={event => {
                              event.dataTransfer.setData(
                                "text/plain",
                                String(lead.id)
                              );
                              setDrag(lead.id);
                            }}
                            onDragEnd={() => setDrag(0)}
                          >
                            <button
                              className="ac-lead-name"
                              onClick={() => open(lead.id)}
                            >
                              <b>{displayName(lead)}</b>
                              <small>
                                {lead.interested_program ||
                                  lead.email ||
                                  lead.phone}
                              </small>
                            </button>
                            <div className="ac-wrap ac-between">
                              <small>
                                {lead.source || "Unspecified source"}
                              </small>
                              <FollowUpDate lead={lead} />
                            </div>
                            <StageSelect
                              lead={lead}
                              busy={stage.isPending}
                              change={move}
                            />
                          </article>
                        ))}
                      </section>
                    );
                  })}
                </div>
              ))}
          </div>
        </section>
      )}
      {panel === "settings" && <LeadSourceSettings onClose={close} />}
      {panel === "details" && active && (
        <LeadDrawer
          trialError={appointments.isError}
          trialLoading={appointments.isLoading}
          lead={active}
          change={move}
          busy={stage.isPending}
          close={close}
          edit={() => setPanel("edit")}
        />
      )}
      {(panel === "add" || panel === "edit") && (
        <LeadEditor
          lead={panel === "edit" ? active : undefined}
          close={() => setPanel(panel === "edit" ? "details" : null)}
          saved={open}
        />
      )}
    </ManagementLayout>
  );
}
