import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, Download, RotateCw } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { QueryState, SchoolWorkspace } from "./SchoolWorkspace";
import Attendance from "./Attendance";

const series = {
  attended: "Visits",
  members: "New students",
  leads: "New leads",
};
const cols = { ...series, missed: "Missed", excused: "Excused" };
const keys = Object.keys(cols) as Array<keyof typeof cols>;
const label = (date: string) =>
  new Date(date + "T00:00:00Z").toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export default function Reports() {
  const [params, setParams] = useSearchParams();
  const follow = params.get("view") === "attendance";
  const [days, setDays] = useState<7 | 30 | 90>(30),
    [metric, setMetric] = useState<keyof typeof series>("attended");
  const [includeSamples, setIncludeSamples] = useState(false);
  const report = trpc.dashboard.schoolReport.useQuery(
      { days },
      {
        refetchOnMount: "always",
        refetchOnWindowFocus: "always",
      }
    ),
    roster = trpc.students.getAnalytics.useQuery(undefined, {
      enabled: !follow,
    });
  const data = report.data,
    counts = data?.leadCounts,
    hasSamples = (counts?.samples ?? 0) > 0,
    showSamples = includeSamples && hasSamples,
    rows = (data?.days ?? []).map(row => ({
      ...row,
      leads:
        showSamples && row.leads !== null
          ? row.leads + (row.sampleLeads ?? 0)
          : row.leads,
    })),
    now = roster.data;
  const leadLabel = showSamples
    ? "New leads (including samples)"
    : "New leads (excluding samples)";
  const max = Math.max(...rows.map(r => r[metric] ?? 0), 0);
  const sum = (k: keyof typeof cols) =>
    rows[0]?.[k] == null
      ? null
      : rows.reduce((total, r) => total + Number(r[k]), 0);
  const visits = sum("attended"),
    missed = sum("missed"),
    rate =
      visits !== null && missed !== null && visits + missed > 0
        ? Math.round((visits * 100) / (visits + missed)) + "%"
        : "—";
  const exportCSV = () => {
    if (!data || !rows.length) return;
    // Only generated dates, numeric aggregates and fixed column names are exported.
    const content = [
      ["Date (UTC)", ...keys.map(k => (k === "leads" ? leadLabel : cols[k]))],
      ...rows.map(r => [r.day, ...keys.map(k => r[k] ?? "")]),
    ]
      .map(r => r.join(","))
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([content], { type: "text/csv;charset=utf-8;" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "school-activity-" + data.start + "-" + data.end + ".csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const reload = () => {
    void report.refetch();
    if (!follow) void roster.refetch();
  };
  return (
    <SchoolWorkspace
      title="Reports"
      description={
        data ? data.start + " – " + data.end + " · UTC" : "School activity"
      }
      actions={
        <>
          <button
            className="school-icon"
            title="Refresh"
            aria-label="Refresh reports"
            disabled={report.isFetching}
            onClick={reload}
          >
            <RotateCw size={17} />
          </button>
          <button
            onClick={exportCSV}
            className="school-btn primary"
            disabled={!rows.length || report.isError}
          >
            <Download size={16} />
            Export daily CSV
          </button>
        </>
      }
    >
      <div className="school-toolbar">
        <div className="school-tabs" role="group" aria-label="Report">
          <button aria-pressed={!follow} onClick={() => setParams({})}>
            Overview
          </button>
          <button
            aria-pressed={follow}
            onClick={() => setParams({ view: "attendance" })}
          >
            Attendance
          </button>
        </div>
        <div className="school-line">
          {hasSamples && (
            <label className="school-line school-muted">
              <input
                type="checkbox"
                checked={includeSamples}
                onChange={event => setIncludeSamples(event.target.checked)}
              />
              Include samples in activity
            </label>
          )}
          <div className="school-tabs" role="group" aria-label="Date range">
            {([7, 30, 90] as const).map(n => (
              <button
                aria-pressed={n === days}
                key={n}
                onClick={() => setDays(n)}
              >
                {n} days
              </button>
            ))}
          </div>
        </div>
      </div>
      <QueryState
        loading={report.isLoading}
        error={report.isError}
        retry={reload}
      >
        {data && (
          <>
            {(!data.available.members ||
              !data.available.leads ||
              !data.available.attendance ||
              (data.canManage && data.paid === null)) && (
              <div role="alert" className="school-row school-panel">
                Some sources are unavailable. Missing values are blank in the
                CSV.
                <button className="school-btn" onClick={reload}>
                  Retry
                </button>
              </div>
            )}
            <div
              className={
                follow
                  ? "school-metrics"
                  : "school-metrics school-report-metrics"
              }
            >
              {!follow && (
                <>
                  <Link to="/leads">
                    <span>Total leads</span>
                    <strong>
                      {counts?.total.toLocaleString("en-US") ?? "—"}
                    </strong>
                    <small>
                      All time
                      {counts?.samples
                        ? " · " +
                          counts.samples.toLocaleString("en-US") +
                          (counts.samples === 1 ? " sample" : " samples")
                        : ""}{" "}
                      →
                    </small>
                  </Link>
                  <button
                    onClick={() => setMetric("leads")}
                    aria-pressed={metric === "leads"}
                  >
                    <span>New leads · {days} days</span>
                    <strong>
                      {sum("leads")?.toLocaleString("en-US") ?? "—"}
                    </strong>
                    <small>
                      {hasSamples
                        ? showSamples
                          ? "Includes samples"
                          : "Excludes samples"
                        : "View daily activity"}
                    </small>
                  </button>
                </>
              )}
              <button
                onClick={() => {
                  setMetric("attended");
                  setParams({ view: "attendance" });
                }}
              >
                <span>Recorded visits</span>
                <strong>{visits ?? "—"}</strong>
                <small>Attendance details →</small>
              </button>
              <div>
                <span>Attendance rate</span>
                <strong>{rate}</strong>
                <small>Excludes excused absences</small>
              </div>
              {follow ? (
                <>
                  <div>
                    <span>Missed</span>
                    <strong>{missed ?? "—"}</strong>
                  </div>
                  <div>
                    <span>Excused</span>
                    <strong>{sum("excused") ?? "—"}</strong>
                  </div>
                </>
              ) : (
                <>
                  <Link to="/students">
                    <span>New students</span>
                    <strong>{sum("members") ?? "—"}</strong>
                    <small>View roster →</small>
                  </Link>
                  {data.canManage && (
                    <div>
                      <span>Tuition payments</span>
                      <strong>{data.paid ?? "—"}</strong>
                      <small>Records marked paid</small>
                    </div>
                  )}
                </>
              )}
            </div>
            {follow ? (
              <Attendance />
            ) : (
              <div className="school-split">
                <article className="school-panel">
                  <div className="school-row">
                    <h2>Daily activity</h2>
                    <select
                      className="school-control"
                      aria-label="Chart series"
                      value={metric}
                      onChange={e =>
                        setMetric(e.target.value as keyof typeof series)
                      }
                    >
                      {Object.entries(series).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <QueryState
                    empty={!max}
                    message={
                      sum(metric) == null
                        ? "Source unavailable"
                        : "No " +
                          series[metric].toLowerCase() +
                          " in this period"
                    }
                  >
                    <div className="school-muted">
                      Daily high: {max} ·{" "}
                      {label(
                        rows.find(r => r[metric] === max)?.day || data.start
                      )}
                    </div>
                    <div
                      className="school-chart"
                      role="img"
                      aria-label={
                        series[metric] +
                        " by day. Values in the daily records table."
                      }
                    >
                      {rows.map(r => (
                        <div key={r.day} title={r.day + ": " + r[metric]}>
                          <i
                            style={{
                              height:
                                ((r[metric] ?? 0) / Math.max(1, max)) * 100 +
                                "%",
                            }}
                          />
                        </div>
                      ))}
                    </div>
                    <div className="school-row school-muted">
                      <span>{label(data.start)}</span>
                      <span>{label(data.end)}</span>
                    </div>
                  </QueryState>
                </article>
                <article className="school-panel">
                  <div className="school-row">
                    <h2>Roster today</h2>
                    <Link
                      to="/students"
                      aria-label="Open roster"
                      className="school-icon"
                    >
                      <ArrowUpRight size={18} />
                    </Link>
                  </div>
                  <QueryState
                    loading={roster.isLoading}
                    error={roster.isError}
                    retry={() => void roster.refetch()}
                    empty={!now?.total}
                    message="No enrollment records yet"
                  >
                    {now && (
                      <>
                        <div className="school-breakdown">
                          {[
                            { label: "Active", value: now.active },
                            { label: "On hold", value: now.pending },
                            { label: "Inactive", value: now.inactive },
                          ].map(r => (
                            <div key={r.label}>
                              <div className="school-row">
                                <span>{r.label}</span>
                                <strong>{r.value}</strong>
                              </div>
                              <div className="school-bar">
                                <i
                                  style={{
                                    width:
                                      (r.value / Math.max(now.total, 1)) * 100 +
                                      "%",
                                  }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="school-foot">
                          <span>{now.total} students</span>
                          <button
                            className="school-btn"
                            onClick={() => setParams({ view: "attendance" })}
                          >
                            {now.atRisk} to follow up <ArrowUpRight size={15} />
                          </button>
                        </div>
                      </>
                    )}
                  </QueryState>
                </article>
              </div>
            )}
            <details className="school-panel">
              <summary style={{ cursor: "pointer", fontWeight: 620 }}>
                Daily records · {days} days
              </summary>
              <div
                className="school-table"
                style={{ maxHeight: 420, marginTop: 12 }}
              >
                <table>
                  <thead>
                    <tr>
                      <th>Date (UTC)</th>
                      {keys.map(k => (
                        <th key={k}>
                          {k === "leads" && hasSamples ? leadLabel : cols[k]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...rows].reverse().map(r => (
                      <tr key={r.day}>
                        <td>{r.day}</td>
                        {keys.map(k => (
                          <td key={k}>{r[k] ?? "—"}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </QueryState>
    </SchoolWorkspace>
  );
}
