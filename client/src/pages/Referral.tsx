import { useState } from "react";
import { Link } from "react-router-dom";
import { Copy, Share2, Users } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { copyText } from "@/components/GrowthWorkspace";
import { useSchoolLink } from "./LeadCapture";
export default function Referral() {
  const scope = useSchoolLink(),
    valid = !!(scope.org || scope.location || scope.slug) && scope.org !== 0 && scope.location !== 0;
  const school = trpc.publicLead.getSchool.useQuery(scope, { enabled: valid, retry: false });
  const [error, setError] = useState("");
  const url = new URL("/lead-capture", window.location.origin);
  if (school.data) {
    url.searchParams.set("org", String(school.data.org));
    if (school.data.location) url.searchParams.set("location", String(school.data.location));
    url.searchParams.set("ref", "friend");
  }
  return (
    <main className="gf gf-public" data-growth="light">
      <section className="gf-card gf-paper">
        <span className="gf-brand">
          <Users size={22} />
          {school.data?.name || "DojoFlow"}
        </span>
        <h1>Invite a friend</h1>
        {!valid || school.isError ? (
          <p>Open your school’s referral link or ask the front desk for one.</p>
        ) : !school.data ? (
          <p role="status">Finding your school…</p>
        ) : (
          <>
            <p>
              Share this invitation for {school.data.locationName || school.data.name}. Your friend decides whether to
              submit their contact details.
            </p>
            <input aria-label="Invitation link" readOnly value={url.href} onFocus={e => e.target.select()} />
            <div className="gf-row">
              <button className="gf-btn gf-primary" onClick={() => copyText(url.href)}>
                <Copy size={16} />
                Copy invitation
              </button>
              {typeof navigator.share === "function" && (
                <button
                  className="gf-btn"
                  onClick={async () => {
                    try {
                      await navigator.share({
                        title: school.data.name,
                        text: "Would you like to try a class with me?",
                        url: url.href,
                      });
                    } catch (e) {
                      if ((e as Error).name !== "AbortError")
                        setError("Could not open sharing. Copy the link instead.");
                    }
                  }}
                >
                  <Share2 size={16} />
                  Share
                </button>
              )}
            </div>
            {error && (
              <p className="gf-error" role="alert">
                {error}
              </p>
            )}
            <Link className="gf-more" to={url.pathname + url.search}>
              Preview invitation
            </Link>
          </>
        )}
        <Link to="/" className="gf-more">
          Return home
        </Link>
      </section>
    </main>
  );
}
