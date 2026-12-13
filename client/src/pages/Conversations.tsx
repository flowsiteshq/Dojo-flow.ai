import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Send, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { GrowthPage, Empty, QueryState, dateText } from "@/components/GrowthWorkspace";
import { trpc } from "@/lib/trpc";

function Thread({ studentId }: { studentId: number }) {
  const query = trpc.conversations.getById.useQuery({ id: studentId }, { refetchInterval: 30000 }),
    [content, setContent] = useState(""),
    [subject, setSubject] = useState(""),
    utils = trpc.useUtils(),
    box = useRef<HTMLDivElement>(null);
  const thread = query.data,
    last = thread?.messages.at(-1);
  const refresh = () =>
    Promise.all([utils.conversations.getById.invalidate({ id: studentId }), utils.conversations.getAll.invalidate()]);
  const send = trpc.conversations.sendMessage.useMutation({
    retry: false,
    onSuccess: async () => {
      setContent("");
      setSubject("");
      await refresh();
      toast.success("Posted to the member portal");
    },
  });
  const read = trpc.conversations.markAsRead.useMutation({ onSuccess: refresh, onError: e => toast.error(e.message) });
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [last?.id]);
  if (!thread) return <QueryState query={query} label="conversation" />;
  const incoming = thread.messages.filter(m => m.senderType === "student"),
    parent = incoming.at(-1);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!content.trim() || send.isPending) return;
    send.mutate({
      id: studentId,
      content,
      subject: subject.trim() || parent?.subject?.slice(0, 200) || undefined,
      parentMessageId: subject.trim() ? undefined : parent?.id,
    });
  }
  return (
    <>
      <div className="gf-between">
        <h2>
          <Link to={"/students/" + thread.id}>
            {thread.firstName} {thread.lastName}
          </Link>
        </h2>
        {last && incoming.some(m => !m.isRead) && (
          <button
            type="button"
            className="gf-btn"
            disabled={read.isPending}
            onClick={() => read.mutate({ id: studentId, through: last.id })}
          >
            <CheckCheck size={16} />
            Mark read
          </button>
        )}
      </div>
      {thread.messages.length === 100 && <small>Showing the latest 100 messages</small>}
      {thread.messages.length ? (
        <div className="gf-messages" ref={box} aria-label="Conversation history">
          {thread.messages.map(m => (
            <article key={m.id} className="gf-bubble" data-staff={m.senderType === "staff"}>
              <small>
                {m.senderName} · {dateText(m.createdAt)}
              </small>
              {m.subject && <b>{m.subject}</b>}
              <p>{m.content}</p>
              {m.senderType === "staff" && <small>{m.isRead ? "Read" : "Posted"}</small>}
            </article>
          ))}
        </div>
      ) : (
        <p>Start a private conversation in the student’s member portal.</p>
      )}
      {thread.active === 1 ? (
        <form className="gf-stack" onSubmit={submit}>
          <label>
            Subject
            <input
              name="subject"
              maxLength={200}
              placeholder={parent?.subject?.slice(0, 200) || "School message"}
              value={subject}
              onChange={e => setSubject(e.target.value)}
              disabled={send.isPending}
            />
          </label>
          <label>
            Message
            <textarea
              value={content}
              onChange={e => setContent(e.target.value)}
              maxLength={4000}
              required
              rows={3}
              disabled={send.isPending}
            />
          </label>
          {send.error && (
            <p role="alert" className="gf-error">
              {send.error.message}
            </p>
          )}
          <div className="gf-between">
            <small>Portal only · no SMS or email</small>
            <button className="gf-btn gf-primary" disabled={send.isPending || !content.trim()}>
              <Send size={16} />
              {send.isPending ? "Posting…" : "Post message"}
            </button>
          </div>
        </form>
      ) : (
        <p className="gf-note">This student does not have an active portal account.</p>
      )}
    </>
  );
}
export default function Conversations() {
  const [search, setSearch] = useState(""),
    [unread, setUnread] = useState(false),
    [params, setParams] = useSearchParams();
  const id = Number(params.get("studentId")),
    selected = Number.isSafeInteger(id) && id > 0 ? id : 0;
  const query = trpc.conversations.getAll.useQuery(undefined, { refetchInterval: 30000 }),
    contacts = trpc.conversations.contacts.useQuery();
  const rows = query.data?.filter(
    t =>
      (!unread || t.unread > 0) &&
      [t.firstName, t.lastName, t.preview].join(" ").toLowerCase().includes(search.trim().toLowerCase())
  );
  function select(id: number) {
    setParams({ studentId: String(id) });
  }
  return (
    <GrowthPage title="Member inbox">
      <div className="gf-inbox">
        <section className="gf-card">
          {contacts.data ? (
            <label>
              New conversation
              <select
                value=""
                onChange={e => {
                  if (e.target.value) select(Number(e.target.value));
                }}
              >
                <option value="">
                  {contacts.data.length ? "Select a portal member" : "No active portal accounts"}
                </option>
                {contacts.data.map(s => (
                  <option value={s.id} key={s.id}>
                    {s.firstName} {s.lastName} · #{s.id}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <QueryState query={contacts} label="contacts" />
          )}
          <label>
            Find a thread
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Name or latest message"
            />
          </label>
          <label className="gf-check">
            <input type="checkbox" checked={unread} onChange={e => setUnread(e.target.checked)} />
            Unread only
          </label>
          {!rows ? (
            <QueryState query={query} label="threads" />
          ) : !rows.length ? (
            <Empty title={query.data?.length ? "No matching threads" : "No messages yet"} />
          ) : (
            <div className="gf-threads">
              {rows.map(t => (
                <button
                  type="button"
                  key={t.id}
                  className="gf-contact"
                  aria-pressed={selected === t.id}
                  onClick={() => select(t.id)}
                >
                  <div className="gf-between">
                    <b>
                      {t.firstName} {t.lastName}
                    </b>
                    {t.unread > 0 && <strong className="gf-late">{t.unread} new</strong>}
                  </div>
                  <span>{t.preview}</span>
                  <small>{dateText(t.createdAt)}</small>
                </button>
              ))}
            </div>
          )}
        </section>
        <section className="gf-card">
          {selected ? (
            <Thread key={selected} studentId={selected} />
          ) : (
            <Empty
              title="Choose a conversation"
              details="Open a thread or select a portal member to write a new private message."
            />
          )}
        </section>
      </div>
    </GrowthPage>
  );
}
