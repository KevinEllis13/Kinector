// Help: anyone on any team asks Kinector a question; Kevin answers from the owner console.
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useMe } from "../auth/AuthProvider";
import { api, type HelpRequest, type HelpStatus } from "../data";
import { useAction } from "../data/hooks";
import { relTime } from "../lib/format";
import { BackButton, ErrorNote, Loading } from "../components/bits";
import { Icon } from "../components/Icon";
import { useToast } from "../components/Toast";

export const helpKeys = { list: ["help"] as const, replies: (id: string) => ["helpReplies", id] as const };
export const useHelpList = () => useQuery({ queryKey: helpKeys.list, queryFn: api.listHelp });

const STATUS: Record<HelpStatus, [string, string]> = {
  open: ["Waiting", "var(--accSoft)"],
  answered: ["Answered", "var(--priSoft)"],
  closed: ["Closed", "var(--line)"],
};
export const HelpBadge = ({ s }: { s: HelpStatus }) => <span className="badge" style={{ background: STATUS[s][1] }}>{STATUS[s][0]}</span>;

/** Ask a question (also shown to teams still waiting for approval). */
export function AskHelp({ onSent }: { onSent?: () => void }) {
  const [body, setBody] = useState("");
  const toast = useToast();
  const ask = useAction((b: string) => api.askHelp(b), [helpKeys.list]);
  return (
    <form className="card" onSubmit={(e) => {
      e.preventDefault();
      if (!body.trim()) return;
      ask.mutate(body.trim(), { onSuccess: () => { setBody(""); toast("Sent to Kinector"); onSent?.(); } });
    }}>
      <div className="field" style={{ margin: 0 }}>
        <label htmlFor="help-ask">Your question</label>
        <textarea id="help-ask" value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} placeholder="Something not working, or not sure how to do something? Ask here." />
      </div>
      <ErrorNote error={ask.error} />
      <button className="btn full" style={{ marginTop: 10 }} disabled={ask.isPending || !body.trim()}>{ask.isPending ? "Sending…" : "Send question"}</button>
    </form>
  );
}

export function HelpList({ items, base }: { items: HelpRequest[]; base: string }) {
  if (!items.length) return <p className="empty">No questions yet.</p>;
  return (
    <div className="list">
      {items.map((h) => (
        <Link key={h.id} to={`${base}/${h.id}`} className="li" style={{ color: "inherit", textDecoration: "none" }}>
          <div className="grow">
            <div className="ttl" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{h.body}</div>
            <div className="meta">{base.startsWith("/owner") ? `${h.askerName} · ${h.teamName} · ` : ""}{relTime(h.updatedAt)}</div>
          </div>
          <HelpBadge s={h.status} />
          <Icon name="chev" size={18} />
        </Link>
      ))}
    </div>
  );
}

export function Help() {
  const { member } = useMe();
  const { data, isLoading, error } = useHelpList();
  const mine = (data ?? []).filter((h) => h.memberId === member.id);
  return (
    <>
      <h1>Help</h1>
      <p className="sub">Questions go straight to the Kinector team. You'll get a notification when we answer.</p>
      <AskHelp />
      <h2>Your questions</h2>
      {isLoading ? <Loading /> : <HelpList items={mine} base="/help" />}
      <ErrorNote error={error} />
    </>
  );
}

/** One question and its replies. The owner sees who asked and can close it. */
export function HelpThread({ owner }: { owner?: boolean }) {
  const { id = "" } = useParams();
  const { data: list } = useHelpList();
  const h = list?.find((x) => x.id === id);
  const { data: replies, isLoading } = useQuery({ queryKey: helpKeys.replies(id), queryFn: () => api.helpReplies(id) });
  const [body, setBody] = useState("");
  const reply = useAction((b: string) => api.replyHelp(id, b), [helpKeys.list, helpKeys.replies(id)]);
  const status = useAction((s: HelpStatus) => api.setHelpStatus(id, s), [helpKeys.list]);
  if (!list) return <Loading />;
  if (!h) return <><BackButton /><p className="empty">That question isn't here anymore.</p></>;
  return (
    <>
      <BackButton to={owner ? "/owner/help" : "/help"} />
      <h1 style={{ fontSize: 22 }}>{owner ? `${h.askerName} · ${h.teamName}` : "Your question"}</h1>
      <p className="sub">{relTime(h.createdAt)} · <HelpBadge s={h.status} /></p>
      <div className="card" style={{ whiteSpace: "pre-wrap" }}>{h.body}</div>
      {isLoading ? <Loading /> : (replies ?? []).map((r) => (
        <div key={r.id} className="card" style={{ whiteSpace: "pre-wrap", marginLeft: r.fromOwner === !!owner ? 28 : 0, background: r.fromOwner ? "var(--priSoft)" : undefined }}>
          <div className="meta" style={{ marginBottom: 4 }}>{r.fromOwner ? "Kinector" : r.name} · {relTime(r.createdAt)}</div>
          {r.body}
        </div>
      ))}
      <form onSubmit={(e) => {
        e.preventDefault();
        if (!body.trim()) return;
        reply.mutate(body.trim(), { onSuccess: () => setBody("") });
      }}>
        <div className="field">
          <label htmlFor="help-reply">{owner ? "Your answer" : "Write back"}</label>
          <textarea id="help-reply" value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} />
        </div>
        <ErrorNote error={reply.error ?? status.error} />
        <div className="btns">
          <button className="btn" disabled={reply.isPending || !body.trim()}>{reply.isPending ? "Sending…" : owner ? "Send answer" : "Send"}</button>
          {h.status !== "closed"
            ? <button type="button" className="btn line" onClick={() => status.mutate("closed")}>{owner ? "Close" : "My question is solved"}</button>
            : <button type="button" className="btn line" onClick={() => status.mutate("open")}>Reopen</button>}
        </div>
      </form>
    </>
  );
}
