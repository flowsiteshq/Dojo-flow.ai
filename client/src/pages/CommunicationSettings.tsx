import { useState } from "react";
import { Link } from "react-router-dom";
import { Copy, ExternalLink } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { GrowthPage, QueryState, copyText } from "@/components/GrowthWorkspace";

export default function CommunicationSettings() {
  const query = trpc.campaigns.overview.useQuery(),
    [location, setLocation] = useState("");
  const params = new URLSearchParams({ org: String(query.data?.org) });
  if (location && query.data?.sites.some(s => String(s.id) === location)) params.set("location", location);
  return (
    <GrowthPage title="Communication channels">
      <div className="gf-cols">
        <section id="links" className="gf-card">
          <h2>School links</h2>
          {!query.data ? (
            <QueryState query={query} label="locations" />
          ) : (
            <>
              <label>
                Route inquiries to
                <select value={location} onChange={e => setLocation(e.target.value)}>
                  <option value="">School-wide</option>
                  {query.data.sites.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              {(
                [
                  ["Intro class request", "/lead-capture"],
                  ["Referral invitation", "/referral"],
                  ["Enrollment request", "/enrollment/form"],
                ] as const
              ).map(([label, path]) => {
                const url = window.location.origin + path + "?" + params;
                return (
                  <div key={label} className="gf-stack">
                    <label>
                      {label}
                      <input readOnly value={url} onFocus={e => e.target.select()} />
                    </label>
                    <div className="gf-row">
                      <button className="gf-btn" onClick={() => copyText(url)}>
                        <Copy size={16} />
                        Copy link
                      </button>
                      <a className="gf-more" href={url} rel="noopener noreferrer" target="_blank">
                        Preview <ExternalLink size={15} />
                      </a>
                    </div>
                  </div>
                );
              })}
              <p>Requests go into Leads. They do not confirm class bookings or charge a card.</p>
            </>
          )}
        </section>
        <div className="gf-stack">
          <section className="gf-card">
            <h2>Member portal</h2>
            <p>
              Send private messages to members with an active portal login. Announcements require owner or administrator
              approval.
            </p>
            <Link className="gf-btn gf-primary" to="/conversations">
              Open inbox
            </Link>
            <Link className="gf-btn" to="/campaigns/create">
              Draft an announcement
            </Link>
          </section>
          <section className="gf-card">
            <h2>Email and SMS campaigns</h2>
            <p>
              Draft and copy messages here. External delivery is not enabled for these campaigns. Use a verified
              provider and a consent-checked audience for distribution.
            </p>
            <Link className="gf-more" to="/campaigns">
              Open drafts
            </Link>
          </section>
          <section className="gf-card">
            <h2>New inquiries</h2>
            <p>Choose how quickly staff should review each new lead and set follow-up reminders.</p>
            <Link className="gf-more" to="/automation">
              Manage follow-ups
            </Link>
            <Link className="gf-more" to="/settings/webhooks">
              Connect a website form
            </Link>
          </section>
        </div>
      </div>
    </GrowthPage>
  );
}
