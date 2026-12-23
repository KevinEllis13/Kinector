import { PostMenu } from "../components/PostMenu";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMe, useWords } from "../auth/AuthProvider";
import { api, type ProblemStatus } from "../data";
import { keys, useAction, useMemberLookup, useMembers, useProblem, useProblems } from "../data/hooks";
import { firstName, isOversight, relTime } from "../lib/format";
import { Avatar, BackButton, ErrorNote, Loading, MicButton, StatusBadge } from "../components/bits";
import { PhotoStrip } from "../photos/Photos";
import { Icon } from "../components/Icon";
import { RaiseProblemSheet, ReplySheet } from "../voice/flows";

export function Problems() {
  const { member } = useMe();
  const problems = useProblems();
  const who = useMemberLookup();
  const [raising, setRaising] = useState<false | "talk" | "type">(false);
  const [show, setShow] = useState<"open" | "resolved">("open");
  const leader = !isOversight(member.role);
  const list = (problems.data ?? []).filter((p) => (show === "open" ? p.status !== "Resolved" : p.status === "Resolved"));

  return (
    <>
      <h1>{leader ? "My problems" : "Problems inbox"}</h1>
      <p className="sub">{leader ? "Talk it through. Coordinators and staff will respond." : "Every coordinator sees every problem leaders send."}</p>
      {leader && (
        <div className="card center">
          <button className="mic big" style={{ margin: "4px auto 10px" }} onClick={() => setRaising("talk")} aria-label="Raise a problem by voice"><Icon name="mic" /></button>
          <div className="ttl">Tap to talk</div>
          <div className="meta">AI writes a summary. You check it before it's sent.</div>
          <button className="btn line sm" style={{ marginTop: 10 }} onClick={() => setRaising("type")}>Type instead</button>
        </div>
      )}
      <div className="seg">
        <button aria-pressed={show === "open"} onClick={() => setShow("open")}>Open</button>
        <button aria-pressed={show === "resolved"} onClick={() => setShow("resolved")}>Resolved</button>
      </div>
      {problems.isLoading ? <Loading /> : list.length ? list.map((p) => {
        const from = who(p.fromMemberId);
        const owner = who(p.ownerMemberId);
        return (
          <Link key={p.id} className={`card tap ${p.urgency === "Urgent" && p.status !== "Resolved" ? "urgent" : ""}`} to={`/problems/${p.id}`}>
            <div className="row">
              <Avatar m={from} />
              <div className="grow"><div className="ttl">{p.title}</div><div className="meta">{leader ? "" : `${from?.name ?? "Someone"} · `}{relTime(p.createdAt)}</div></div>
            </div>
            <div className="btns" style={{ marginTop: 8 }}>
              <StatusBadge s={p.status} />
              {p.urgency !== "Normal" && <span className={`badge ${p.urgency === "Urgent" ? "b-r" : "b-y"}`}>{p.urgency}</span>}
              {owner && <span className="badge b-b">Owner: {owner.name}</span>}
              {p.replyCount > 0 && <span className="badge b-b">{p.replyCount} repl{p.replyCount > 1 ? "ies" : "y"}</span>}
            </div>
          </Link>
        );
      }) : <p className="empty">{show === "open" ? "No open problems." : "Nothing resolved yet."}</p>}
      {raising && <RaiseProblemSheet startTyping={raising === "type"} onClose={() => setRaising(false)} />}
    </>
  );
}

export function ProblemView() {
  const words = useWords();
  const { id = "" } = useParams();
  const { member } = useMe();
  const q = useProblem(id);
  const members = useMembers();
  const who = useMemberLookup();
  const [text, setText] = useState("");
  const [voice, setVoice] = useState(false);
  const refresh = [keys.problem(id), keys.problems] as const;
  const reply = useAction((body: string) => api.replyToProblem(id, body), refresh);
  const update = useAction((patch: { status?: ProblemStatus; ownerMemberId?: string | null }) => api.updateProblem(id, patch), refresh);

  if (q.isLoading) return <Loading />;
  const p = q.data;
  if (!p) return <><BackButton to="/problems" /><p className="empty">This problem isn't available.</p></>;
  const from = who(p.fromMemberId);
  const oversight = isOversight(member.role);
  const owners = (members.data ?? []).filter((m) => m.role !== "leader");

  return (
    <>
      <BackButton />
      <h1 style={{ fontSize: 22 }}>{p.title}</h1>
      <div className="btns" style={{ marginBottom: 10 }}>
        <StatusBadge s={p.status} />
        {p.urgency === "Urgent" && <span className="badge b-r">Urgent</span>}
        <span className="meta">{from?.name} · {relTime(p.createdAt)}</span>
      </div>
      {p.urgency === "Urgent" && p.status !== "Resolved" && (
        <div className="card urgent" style={{ fontSize: 15 }}>
          <b>Follow {words.safety} now.</b> If anyone is in danger, call 911 first. The app never replaces a phone call.
          {from?.phone && oversight && <div style={{ marginTop: 8 }}><a className="btn sm" href={`tel:+${from.phone}`} style={{ display: "inline-block", textDecoration: "none" }}>Call {firstName(from.name)}</a></div>}
        </div>
      )}
      <div className="ai">
        <b>SUMMARY · approved by {from?.name ?? "the leader"}</b>
        <dl className="kv" style={{ marginTop: 6 }}>
          <dt>What</dt><dd>{p.what || "—"}</dd>
          <dt>Who</dt><dd>{p.who || "—"}</dd>
          <dt>Help needed</dt><dd>{p.help || "—"}</dd>
          <dt>Urgency</dt><dd>{p.urgency}</dd>
        </dl>
      </div>
      <PhotoStrip paths={p.photos} />
      {p.transcript && <details className="card"><summary className="ttl">What they said (full text)</summary><p className="quote">{p.transcript}</p></details>}

      {oversight && (
        <div className="card">
          <div className="field">
            <label htmlFor="own">Owner</label>
            <select id="own" value={p.ownerMemberId ?? ""} onChange={(e) => update.mutate({ ownerMemberId: e.target.value || null })}>
              <option value="">Unassigned</option>
              {owners.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <div className="btns">
            {p.status !== "Resolved"
              ? <button className="btn sm" disabled={update.isPending} onClick={() => update.mutate({ status: "Resolved" })}>Mark resolved</button>
              : <button className="btn line sm" disabled={update.isPending} onClick={() => update.mutate({ status: "In progress" })}>Reopen</button>}
          </div>
          <ErrorNote error={update.error} />
        </div>
      )}

      <h2>Responses</h2>
      {p.replies.length ? p.replies.map((r) => {
        const by = who(r.byMemberId);
        return (
          <div key={r.id} className={`msg ${r.byMemberId === member.id ? "me" : ""}`}>
            <Avatar m={by} />
            <div className="bub"><div className="who">{by?.name ?? "Someone"} · {relTime(r.createdAt)}</div>{r.body}</div>
            <PostMenu kind="reply" id={r.id} byMemberId={r.byMemberId} />
          </div>
        );
      }) : <p className="sub">No responses yet.</p>}
      <ErrorNote error={reply.error} />
      <form className="row" style={{ marginTop: 8 }} onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) reply.mutate(text.trim(), { onSuccess: () => setText("") });
      }}>
        <input className="grow" aria-label="Reply" value={text} onChange={(e) => setText(e.target.value)}
          style={{ border: "1.5px solid var(--line)", background: "var(--card)", borderRadius: 99, padding: "12px 16px", fontSize: 16 }}
          placeholder={oversight ? `Reply to ${firstName(from?.name ?? "them")}` : "Add an update"} />
        <button className="btn sm" disabled={!text.trim() || reply.isPending}>Send</button>
        <MicButton small label="Reply by voice" onClick={() => setVoice(true)} />
      </form>
      {voice && <ReplySheet problemId={p.id} toName={oversight ? firstName(from?.name ?? "the leader") : "your coordinators"} onClose={() => setVoice(false)} />}
    </>
  );
}
