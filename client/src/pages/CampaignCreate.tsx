import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { GrowthPage, QueryState, copyText } from "@/components/GrowthWorkspace";
import { toast } from "sonner";
type Channel = "portal" | "email" | "sms";
type Audience = "students" | "leads";
type Campaign = {
  id: number;
  name: string;
  subject: string;
  message: string;
  channel: string;
  program: string | null;
  audience: string;
  state: string;
  revision: number;
  recipients: number;
  preview: { count: number; stamp: string } | null;
};
function Editor({ record, refresh }: { record?: Campaign; refresh: () => unknown }) {
  const navigate = useNavigate(),
    utils = trpc.useUtils(),
    overview = trpc.campaigns.overview.useQuery();
  const [channel, setChannel] = useState<Channel>((record?.channel as Channel) || "portal"),
    [audience, setAudience] = useState<Audience>((record?.audience as Audience) || "students");
  const [name, setName] = useState(record?.name || ""),
    [subject, setSubject] = useState(record?.subject || ""),
    [message, setMessage] = useState(record?.message || ""),
    [program, setProgram] = useState(record?.program || "");
  const locked = record?.state === "published";
  const portal = channel === "portal",
    needsSubject = channel !== "sms",
    limit = channel === "sms" ? 480 : 4000;
  const dirty =
    !record ||
    record.name !== name ||
    record.channel !== channel ||
    record.audience !== audience ||
    record.subject !== subject ||
    record.message !== message ||
    (record.program || "") !== program;
  const approvedRole = overview.data && ["admin", "owner"].includes(overview.data.role);
  const save = trpc.campaigns.save.useMutation({
    onSuccess: async result => {
      await Promise.all([utils.campaigns.getAll.invalidate(), utils.campaigns.getById.invalidate({ id: result.id })]);
      toast.success("Draft saved");
      navigate("/campaigns/" + result.id, { replace: true });
    },
  });
  const publish = trpc.campaigns.publish.useMutation({
    retry: false,
    onSuccess: async result => {
      await Promise.all([
        utils.campaigns.getAll.invalidate(),
        utils.campaigns.getById.invalidate({ id: record!.id }),
        utils.conversations.getAll.invalidate(),
      ]);
      toast.success("Posted to " + result.count + " member inboxes.");
    },
  });
  const busy = save.isPending || publish.isPending;
  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    if (locked || busy) return;
    save.mutate({
      id: record?.id,
      revision: record?.revision,
      name,
      channel,
      audience,
      subject: needsSubject ? subject : "",
      message,
      program: program || undefined,
    });
  };
  function approve() {
    if (!record?.preview || dirty || busy || locked || !approvedRole) return;
    if (
      window.confirm(
        "Publish this announcement to " +
          record.preview.count +
          " active student portal inboxes? This cannot be recalled."
      )
    )
      publish.mutate({ id: record.id, stamp: record.preview.stamp });
  }
  return (
    <div className="gf-cols">
      <form className="gf-card" onSubmit={handleSave}>
        <h2>{locked ? "Published announcement" : "Message details"}</h2>
        <fieldset disabled={busy || locked} className="gf-stack">
          <label>
            Campaign name
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              maxLength={180}
              required
              placeholder="Spring belt testing"
            />
          </label>
          <div className="gf-pair">
            <label>
              Channel
              <select
                value={channel}
                onChange={e => {
                  const next = e.target.value as Channel;
                  setChannel(next);
                  if (next === "portal") setAudience("students");
                  if (next === "sms") setSubject("");
                }}
              >
                <option value="portal">Member portal</option>
                <option value="email">Email copy</option>
                <option value="sms">SMS copy</option>
              </select>
            </label>
            <label>
              Audience
              <select
                value={audience}
                disabled={portal || locked}
                onChange={e => {
                  setAudience(e.target.value as Audience);
                  setProgram("");
                }}
              >
                <option value="students">Active students</option>
                {!portal && <option value="leads">Leads</option>}
              </select>
            </label>
          </div>
          {audience === "students" && (
            <label>
              Program
              <select value={program} onChange={e => setProgram(e.target.value)}>
                <option value="">All programs</option>
                {program && !overview.data?.programs.some(x => x.name === program) && (
                  <option value={program}>{program}</option>
                )}
                {overview.data?.programs.map(
                  item =>
                    item.name && (
                      <option key={item.name} value={item.name}>
                        {item.name}
                      </option>
                    )
                )}
              </select>
            </label>
          )}
          {needsSubject && (
            <label>
              Subject
              <input value={subject} onChange={e => setSubject(e.target.value)} required maxLength={200} />
            </label>
          )}
          <label>
            Message
            <textarea
              value={message}
              onChange={e => setMessage(e.target.value)}
              rows={7}
              required
              maxLength={limit}
              placeholder="What should your audience know or do?"
            />
          </label>
          <small className={message.length > limit ? "gf-late" : ""}>
            {message.length.toLocaleString()} / {limit.toLocaleString()} characters
          </small>
        </fieldset>
        {save.error && (
          <p role="alert" className="gf-error">
            {save.error.message}
          </p>
        )}
        {!locked && (
          <button
            className="gf-btn gf-primary"
            disabled={
              busy ||
              !dirty ||
              !name.trim() ||
              !message.trim() ||
              message.length > limit ||
              (needsSubject && !subject.trim())
            }
          >
            {save.isPending ? "Saving…" : "Save draft & review"}
          </button>
        )}
      </form>
      <section className="gf-card">
        <div className="gf-between">
          <h2>Preview</h2>
          <span className={locked ? "gf-good" : "gf-caption"}>
            {locked ? "Published" : dirty ? "Unsaved" : "Saved draft"}
          </span>
        </div>
        <div className="gf-preview">
          {needsSubject && (
            <>
              <strong>{subject || "Subject"}</strong>
              {"\n\n"}
            </>
          )}
          {message || "Your message will appear here."}
        </div>
        {locked ? (
          <p>Posted to {record.recipients} member inboxes.</p>
        ) : portal ? (
          <>
            {dirty ? (
              <p>Save this draft to check the exact number of recipients.</p>
            ) : (
              record?.preview && (
                <>
                  <h3>{record.preview.count} eligible members</h3>
                  <p>
                    Active students with active portal accounts{program ? " in " + program : ""}. No email or SMS is
                    sent.
                  </p>
                  {approvedRole ? (
                    <button className="gf-btn gf-primary" disabled={busy || !record.preview.count} onClick={approve}>
                      {publish.isPending ? "Publishing…" : "Publish to portal"}
                    </button>
                  ) : (
                    <small>Only an owner or administrator can publish.</small>
                  )}
                  <button className="gf-btn" disabled={busy} onClick={() => refresh()}>
                    Refresh audience
                  </button>
                </>
              )
            )}
          </>
        ) : (
          <p className="gf-note">Copy only. This campaign will not be emailed or texted by DojoFlow.</p>
        )}
        {publish.error && (
          <p className="gf-error" role="alert">
            {publish.error.message}
          </p>
        )}
        <button
          className="gf-btn"
          disabled={!message.trim()}
          onClick={() => copyText([subject, message].filter(Boolean).join("\n\n"))}
        >
          Copy message
        </button>
      </section>
    </div>
  );
}
export default function CampaignCreate() {
  const { id } = useParams(),
    campaignId = Number(id);
  const query = trpc.campaigns.getById.useQuery(
    { id: campaignId },
    { enabled: !!id && Number.isSafeInteger(campaignId) && campaignId > 0, refetchOnWindowFocus: false }
  );
  return (
    <GrowthPage
      title={id ? "Review campaign" : "New campaign"}
      action={
        <Link className="gf-btn" to="/campaigns">
          Campaigns
        </Link>
      }
    >
      {id && !query.data ? (
        <QueryState query={query} label="campaign" />
      ) : (
        <Editor
          key={String(query.data?.revision ?? 0) + ":" + (id || "new") + ":" + query.data?.state}
          record={query.data}
          refresh={query.refetch}
        />
      )}
    </GrowthPage>
  );
}
