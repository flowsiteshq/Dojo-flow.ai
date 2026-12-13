import { useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { QueryState, WorkspaceSearch } from "./SchoolWorkspace";

export default function Attendance() {
  const [page, setPage] = useState(1),
    [q, setQ] = useState(""),
    [sort, setSort] = useState<"name" | "enrollment">("name");
  const limit = 8;
  const query = trpc.students.getListWithFilters.useQuery({
    page,
    limit,
    status: "At Risk",
    search: q.trim() || undefined,
    sortBy: sort,
    sortOrder: "asc",
  });
  const total = query.data?.total ?? 0,
    pages = Math.ceil(total / limit);
  const search = (v: string) => {
    setQ(v);
    setPage(1);
  };
  return (
    <article className="school-panel">
      <div className="school-row">
        <div>
          <h2>Attendance follow-up</h2>
          <p className="school-muted">
            Active students without a recorded visit for at least 14 days, as of
            today.
          </p>
        </div>
        <Link to="/students?filter=needs-attention" className="school-btn">
          Open roster <ArrowUpRight size={15} />
        </Link>
      </div>
      <div className="school-toolbar">
        <WorkspaceSearch label="Find a student" value={q} onChange={search} />
        <select
          className="school-control"
          value={sort}
          onChange={e => {
            setSort(e.target.value === "name" ? "name" : "enrollment");
            setPage(1);
          }}
          aria-label="Sort students"
        >
          <option value="name">First name</option>
          <option value="enrollment">Earliest enrollment</option>
        </select>
      </div>
      <QueryState
        loading={query.isLoading}
        error={query.isError}
        retry={() => void query.refetch()}
        empty={!query.data?.students.length}
        message={q ? "No matches" : "No students need follow-up"}
        action={
          q || page > 1 ? (
            <button className="school-btn" onClick={() => search("")}>
              Reset search
            </button>
          ) : null
        }
      >
        <div className="school-list">
          {query.data?.students.map(s => (
            <div className="school-row" key={s.id}>
              <div>
                <h3>
                  {s.firstName} {s.lastName}
                </h3>
                <div className="school-muted">
                  {s.program || "No program assigned"}
                </div>
              </div>
              <div className="school-line">
                <span className="school-muted">
                  {s.lastAttendedAt
                    ? "Last visit: " + String(s.lastAttendedAt).slice(0, 10)
                    : "No recorded visits"}
                </span>
                <Link className="school-btn" to={"/students/" + s.id}>
                  Profile <ArrowUpRight size={15} />
                </Link>
              </div>
            </div>
          ))}
        </div>
        <div className="school-foot">
          <span className="school-muted">
            {(page - 1) * limit + 1}–{Math.min(page * limit, total)} of {total}
          </span>
          <div className="school-line">
            <button
              className="school-icon"
              aria-label="Previous page"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft size={18} />
            </button>
            {page} / {pages}
            <button
              className="school-icon"
              aria-label="Next page"
              disabled={page >= pages}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      </QueryState>
    </article>
  );
}
