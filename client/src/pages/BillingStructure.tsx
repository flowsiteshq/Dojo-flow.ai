import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { Ledger, Problem, Waiting } from "@/components/Commerce";
import { trpc } from "@/lib/trpc";

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
export default function BillingStructure() {
  const plans = trpc.billing.getPrograms.useQuery(undefined, { retry: false });
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState("name");
  const shown = (plans.data ?? [])
    .filter(p =>
      [p.name, p.type, p.billing]
        .join(" ")
        .replaceAll("_", " ")
        .toLowerCase()
        .includes(filter.trim().toLowerCase())
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : (a.price ?? Infinity) - (b.price ?? Infinity)
    );
  return (
    <Ledger
      title="Program pricing"
      note="Review rates and enrollment requirements at your school."
      action={
        <Link className="dc-btn primary" to="/programs">
          Manage programs <ArrowUpRight size={17} />
        </Link>
      }
    >
      {plans.isLoading ? (
        <Waiting />
      ) : plans.isError ? (
        <Problem
          text="Couldn’t load pricing. Check your school admin permissions."
          onRetry={() => plans.refetch()}
        />
      ) : !plans.data?.length ? (
        <section className="dc-panel">
          <h2>No programs yet</h2>
          <p>
            Add a program to set a rate, billing interval and enrollment
            requirements.
          </p>
          <Link className="dc-link" to="/programs">
            Add a program →
          </Link>
        </section>
      ) : (
        <>
          <div className="dc-tools">
            <input
              type="search"
              aria-label="Search pricing"
              placeholder="Search program or billing interval"
              value={filter}
              onChange={e => setFilter(e.target.value)}
            />
            <select
              aria-label="Sort pricing"
              value={sort}
              onChange={e => setSort(e.target.value)}
            >
              <option value="name">Program name</option>
              <option value="price">Lowest price</option>
            </select>
          </div>
          {!shown.length ? (
            <button className="dc-btn" onClick={() => setFilter("")}>
              No matches · Clear search
            </button>
          ) : (
            <div className="dc-grid">
              {shown.map(p => (
                <article className="dc-panel" key={p.id}>
                  <div className="dc-row">
                    <p>{p.type.replaceAll("_", " ")}</p>
                    <span className={"dc-pill " + (p.isActive ? "ok" : "")}>
                      {p.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <h2>{p.name}</h2>
                  <div>
                    <strong className="dc-stat">
                      {p.price === null
                        ? "Not set"
                        : dollars.format(p.price / 100)}
                    </strong>
                    <p>
                      {p.billing?.replaceAll("_", " ") || "No billing interval"}
                    </p>
                  </div>
                  <p>
                    {[
                      p.waiverRequired && "Waiver",
                      p.approvalRequired && "Approval",
                      p.paymentRequired && "Payment",
                    ]
                      .filter(Boolean)
                      .join(" · ") || "No prerequisites"}
                    {p.waiverRequired || p.paymentRequired || p.approvalRequired
                      ? " required"
                      : ""}
                  </p>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </Ledger>
  );
}
