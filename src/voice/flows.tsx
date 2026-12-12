// The voice flows: raise a problem, share a win, log a check-in.
import { useFeature, useWords } from "../auth/AuthProvider";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Member, type Urgency } from "../data";
import { keys, useAction } from "../data/hooks";
import { useToast } from "../components/Toast";
import { ErrorNote } from "../components/bits";
import { SaidFooter, VoiceSheet, type ReviewProps } from "./VoiceSheet";
import { cleanCheckin, cleanProblem, cleanText } from "./shapes";
import { PhotoAttach, uploadAll, type PickedPhoto } from "../photos/Photos";

export function Field({ id, label, value, onChange, multiline }: { id: string; label: string; value: string; onChange: (v: string) => void; multiline?: boolean }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {multiline
        ? <textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} />
        : <input id={id} value={value} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}

/* ---------------- Raise a problem ---------------- */

export function RaiseProblemSheet({ onClose, startTyping }: { onClose: () => void; startTyping?: boolean }) {
  return (
    <VoiceSheet
      kind="problem" title="Raise a problem" hint="Tap and say what happened. Up to 3 minutes."
      startTyping={startTyping} onClose={onClose}
      review={(r) => <ProblemReview {...r} onDone={onClose} />}
    />
  );
}

function ProblemReview({ said, ai, aiNote, onDone }: ReviewProps & { onDone: () => void }) {
  const words = useWords();
  const [p, setP] = useState(() => cleanProblem(ai, said));
  const toast = useToast();
  const nav = useNavigate();
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const photosOn = useFeature("photos");
  const send = useAction(async () => api.raiseProblem({ ...p, transcript: said, photos: await uploadAll("problems", photos) }), [keys.problems]);
  const set = (k: keyof typeof p) => (v: string) => setP({ ...p, [k]: v });
  return (
    <>
      <div className="ai"><b>{ai ? "AI SUMMARY · check it and fix anything wrong" : "CHECK IT BEFORE IT'S SENT"}</b></div>
      <Field id="pr-title" label="Title" value={p.title} onChange={set("title")} />
      <Field id="pr-what" label="What happened" value={p.what} onChange={set("what")} multiline />
      <Field id="pr-who" label="Who" value={p.who} onChange={set("who")} />
      <Field id="pr-help" label="Help needed" value={p.help} onChange={set("help")} multiline />
      <div className="field">
        <label htmlFor="pr-urg">Urgency</label>
        <select id="pr-urg" value={p.urgency} onChange={(e) => setP({ ...p, urgency: e.target.value as Urgency })}>
          {["Normal", "Soon", "Urgent"].map((u) => <option key={u}>{u}</option>)}
        </select>
      </div>
      {p.urgency === "Urgent" && (
        <p className="card urgent" style={{ fontSize: 15 }}>
          <b>If anyone is in danger, call 911 first.</b> Follow {words.safety}. The app never replaces a phone call.
        </p>
      )}
      {photosOn && <PhotoAttach photos={photos} onChange={setPhotos} />}
      <SaidFooter said={said} aiNote={aiNote} />
      <p className="note">Goes to all coordinators and staff. Nothing is sent until you tap Send.</p>
      <ErrorNote error={send.error} />
      <button className="btn full" disabled={send.isPending || !p.title.trim()} onClick={() =>
        send.mutate(undefined, {
          onSuccess: () => {
            toast("Sent to all coordinators and staff");
            onDone();
            nav("/problems");
          },
        })}>
        {send.isPending ? "Sending…" : "Send to coordinators"}
      </button>
    </>
  );
}

/* ---------------- Share a win ---------------- */

export function ShareWinSheet({ onClose }: { onClose: () => void }) {
  return (
    <VoiceSheet
      kind="win" title="Share a win" hint="Tell the team something good that happened." onClose={onClose}
      review={(r) => <WinReview {...r} onDone={onClose} />}
    />
  );
}

function WinReview({ said, ai, aiNote, onDone }: ReviewProps & { onDone: () => void }) {
  const [text, setText] = useState(() => cleanText(ai, said).text);
  const toast = useToast();
  const nav = useNavigate();
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const photosOn = useFeature("photos");
  const post = useAction(async () => api.postWin(text.trim(), await uploadAll("wins", photos)), [keys.wins]);
  return (
    <>
      <Field id="win-text" label="Your win" value={text} onChange={setText} multiline />
      {photosOn && <PhotoAttach photos={photos} onChange={setPhotos} />}
      <SaidFooter said={said} aiNote={aiNote} />
      <ErrorNote error={post.error} />
      <button className="btn full" style={{ marginTop: 12 }} disabled={post.isPending || !text.trim()} onClick={() =>
        post.mutate(undefined, { onSuccess: () => { toast("Win posted to the whole team"); onDone(); nav("/wins"); } })}>
        {post.isPending ? "Posting…" : "Post win"}
      </button>
    </>
  );
}

/* ---------------- Log a check-in ---------------- */

export function CheckinSheet({ about, onClose }: { about: Member; onClose: () => void }) {
  return (
    <VoiceSheet
      kind="checkin" title="Log a check-in" hint="Say how the conversation went, right after it."
      context={{ about: about.name }} onClose={onClose}
      review={(r) => <CheckinReview {...r} about={about} onDone={onClose} />}
    />
  );
}

function CheckinReview({ said, ai, aiNote, about, onDone }: ReviewProps & { about: Member; onDone: () => void }) {
  const [c, setC] = useState(() => cleanCheckin(ai, said));
  const toast = useToast();
  const save = useAction(
    () => api.addCheckin({ memberId: about.id, topic: c.topic, summary: c.summary, followUp: c.follow_up }),
    [keys.checkins(about.id), keys.last],
  );
  return (
    <>
      <div className="ai"><b>{ai ? "AI CHECK-IN NOTE" : "CHECK-IN NOTE"}</b></div>
      <Field id="ck-topic" label="Topic" value={c.topic} onChange={(v) => setC({ ...c, topic: v })} />
      <Field id="ck-sum" label="Summary" value={c.summary} onChange={(v) => setC({ ...c, summary: v })} multiline />
      <Field id="ck-fu" label="Follow-up" value={c.follow_up} onChange={(v) => setC({ ...c, follow_up: v })} />
      <SaidFooter said={said} aiNote={aiNote} />
      <p className="note">Only staff and their coordinator can see this. {about.name.split(" ")[0]} never sees it.</p>
      <ErrorNote error={save.error} />
      <button className="btn full" disabled={save.isPending} onClick={() =>
        save.mutate(undefined, { onSuccess: () => { toast("Check-in saved · last connected reset"); onDone(); } })}>
        {save.isPending ? "Saving…" : "Save"}
      </button>
    </>
  );
}

/* ---------------- Reply to a problem by voice ---------------- */

export function ReplySheet({ problemId, toName, onClose }: { problemId: string; toName: string; onClose: () => void }) {
  return (
    <VoiceSheet
      kind="reply" title="Reply by voice" hint={`Speak your reply to ${toName}.`} onClose={onClose}
      review={(r) => <ReplyReview {...r} problemId={problemId} onDone={onClose} />}
    />
  );
}

function ReplyReview({ said, ai, aiNote, problemId, onDone }: ReviewProps & { problemId: string; onDone: () => void }) {
  const [text, setText] = useState(() => cleanText(ai, said).text);
  const send = useAction(() => api.replyToProblem(problemId, text.trim()), [keys.problem(problemId), keys.problems]);
  return (
    <>
      <Field id="rp-text" label="Reply" value={text} onChange={setText} multiline />
      <SaidFooter said={said} aiNote={aiNote} />
      <ErrorNote error={send.error} />
      <button className="btn full" style={{ marginTop: 12 }} disabled={send.isPending || !text.trim()}
        onClick={() => send.mutate(undefined, { onSuccess: onDone })}>
        {send.isPending ? "Sending…" : "Send"}
      </button>
    </>
  );
}

/* ---------------- Say a message, then drop it into a text box ---------------- */

export function SayItSheet({ title, hint, onUse, onClose }: { title: string; hint: string; onUse: (text: string) => void; onClose: () => void }) {
  return (
    <VoiceSheet
      kind="chat" title={title} hint={hint} onClose={onClose}
      review={(r) => <SayItReview {...r} onUse={(t) => { onUse(t); onClose(); }} />}
    />
  );
}

function SayItReview({ said, ai, aiNote, onUse }: ReviewProps & { onUse: (text: string) => void }) {
  const [text, setText] = useState(() => cleanText(ai, said).text);
  return (
    <>
      <Field id="say-text" label="Message" value={text} onChange={setText} multiline />
      <SaidFooter said={said} aiNote={aiNote} />
      <button className="btn full" style={{ marginTop: 12 }} disabled={!text.trim()} onClick={() => onUse(text.trim())}>Use this</button>
    </>
  );
}
