import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Copy, ExternalLink, CircleCheck } from "lucide-react";
import { GrowthPage, QueryState, copyText } from "@/components/GrowthWorkspace";
import { trpc } from "@/lib/trpc";

function Sample({ org, location }: { org: number; location?: number }) {
  const endpoint = window.location.origin + "/api/webhook/leads/create";
  const [state, setState] = useState<"ready" | "pending" | "valid" | "error">("ready");
  const [failure, setFailure] = useState("");
  const example = JSON.stringify(
    {
      org,
      location,
      name: "Alex Example",
      email: "alex@example.org",
      message: "Interested in an intro class.",
      utm_source: "website",
      validateOnly: true,
    },
    null,
    2
  );
  async function check() {
    setState("pending");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: example,
      });
      const result = await response.json();
      if (response.ok && result.success === true && result.created === false) {
        setState("valid");
        return;
      }
      setFailure(typeof result.error === "string" ? result.error : "Unexpected webhook response.");
    } catch {
      setFailure("Could not reach your site. Check the connection and try again.");
    }
    setState("error");
  }
  return (
    <section className="gf-card">
      <h2>Connect an existing form</h2>
      <label>
        POST · application/json
        <input readOnly value={endpoint} onFocus={e => e.target.select()} />
      </label>
      <div className="gf-row">
        <button className="gf-btn" onClick={() => copyText(endpoint)}>
          <Copy size={16} />
          Copy endpoint
        </button>
      </div>
      <div className="gf-between">
        <h3>Test request</h3>
        <button className="gf-btn" onClick={() => copyText(example)}>
          <Copy size={16} />
          Copy JSON
        </button>
      </div>
      <pre className="gf-preview" style={{ margin: 0, overflowWrap: "anywhere" }}>
        {example}
      </pre>
      <button className="gf-btn gf-primary" disabled={state === "pending"} onClick={check}>
        {state === "pending" ? "Checking…" : "Validate without saving"}
      </button>
      {state === "valid" && (
        <div role="status" className="gf-good">
          <CircleCheck size={16} />
          Valid request and school. No lead created.
        </div>
      )}
      {state === "error" && (
        <p role="alert" className="gf-error">
          {failure}
        </p>
      )}
      <p>
        For live submissions, replace the sample details, then set <code>validateOnly</code> to <code>false</code>. Each
        accepted request creates a new inquiry.
      </p>
    </section>
  );
}
export default function WebhookSettings() {
  const query = trpc.campaigns.overview.useQuery();
  const [site, setSite] = useState("");
  const org = query.data?.org,
    location = query.data?.sites.find(s => String(s.id) === site)?.id;
  const url = window.location.origin + "/lead-capture?org=" + org + (location ? "&location=" + location : "");
  return (
    <GrowthPage
      title="Website inquiries"
      action={
        <Link to="/settings/communication" className="gf-btn">
          <ArrowLeft size={16} />
          Channels
        </Link>
      }
    >
      {!org ? (
        <QueryState query={query} label="school settings" />
      ) : (
        <div className="gf-cols">
          <div className="gf-stack">
            <section className="gf-card">
              <h2>Use the hosted form</h2>
              <label>
                Send requests to
                <select value={site} onChange={e => setSite(e.target.value)}>
                  <option value="">School-wide</option>
                  {query.data?.sites.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Public link
                <input readOnly value={url} onFocus={e => e.target.select()} />
              </label>
              <div className="gf-row">
                <button className="gf-btn gf-primary" onClick={() => copyText(url)}>
                  <Copy size={16} />
                  Copy link
                </button>
                <a href={url} target="_blank" rel="noopener noreferrer" className="gf-more">
                  Preview form <ExternalLink size={15} />
                </a>
              </div>
              <p>
                The link and test request use the same destination. New inquiries appear in{" "}
                <Link className="gf-more" to="/leads">
                  Leads
                </Link>
              </p>
            </section>
            <section className="gf-card">
              <h2>Submission requirements</h2>
              <p>
                Send a JSON object from your website’s server with the numeric <code>org</code>, a full{" "}
                <code>name</code> or separate <code>firstName</code> and <code>lastName</code>, and an{" "}
                <code>email</code> or <code>phone</code>.
              </p>
              <p>
                Optional fields: numeric <code>location</code>, <code>program</code>, <code>message</code>,{" "}
                <code>source</code>, and <code>utm_source</code>, <code>utm_medium</code>, <code>utm_campaign</code>,{" "}
                <code>utm_content</code> and <code>utm_term</code>.
              </p>
              <p>
                Expect HTTP 200 for validation or 201 for a saved inquiry. Correct 400 or 404 errors before retrying. On
                429, wait a minute. For other errors, check Leads before submitting again.
              </p>
              <p className="gf-note">
                This public endpoint accepts inquiries only. Never include API keys, payment data or sensitive medical
                information.
              </p>
            </section>
          </div>
          <Sample key={url} org={org} location={location} />
        </div>
      )}
    </GrowthPage>
  );
}
