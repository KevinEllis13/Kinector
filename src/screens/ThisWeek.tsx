// Home screen pieces for the week: the main things to focus on, this week's events,
// the weekly training video (it pops up until it's watched), and questions leaders
// send to staff after watching it.
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMe } from "../auth/AuthProvider";
import { api, type Pack } from "../data";
import { chatKeys, packKeys, useAction, useEvents, useFocus, useMembers, useQuestions, weekKeys } from "../data/hooks";
import { addDays, firstName, isStaff, localDate, mondayOf, relTime } from "../lib/format";
import { Avatar, ErrorNote, MicButton } from "../components/bits";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { Field, SayItSheet } from "../voice/flows";
import { EventCard } from "./Plan";

/* ---------------- The main things to focus on this week ---------------- */

export function FocusCard() {
  const { member } = useMe();
  const week = mondayOf(localDate());
  const focus = useFocus(week);
  const staff = isStaff(member.role);
  const [edit, setEdit] = useState(false);
  const items = focus.data ?? [];
  if (!items.length && !staff) return null;
  return (
    <>
      <h2>Focus this week {staff && <button className="link" style={{ background: "none", border: 0, padding: 0 }} onClick={() => setEdit(true)}>{items.length ? "Edit" : "Set it"}</button>}</h2>
      {items.length ? (
        <div className="card" style={{ borderLeft: "4px solid var(--pri)" }}>
          <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6 }}>
            {items.map((f) => <li key={f.id} style={{ fontWeight: 600 }}>{f.body}</li>)}
          </ol>
        </div>
      ) : (
        <button className="card tap" style={{ width: "100%", textAlign: "left" }} onClick={() => setEdit(true)}>
          <div className="ttl">What should everyone focus on this week?</div>
          <div className="meta">Add 1 to 5 things. Everyone sees them at the top of their home screen.</div>
        </button>
      )}
      {edit && <FocusSheet week={week} current={items.map((f) => f.body)} onClose={() => setEdit(false)} />}
    </>
  );
}

function FocusSheet({ week, current, onClose }: { week: string; current: string[]; onClose: () => void }) {
  const toast = useToast();
  const [lines, setLines] = useState(() => [...current, "", "", "", "", ""].slice(0, Math.max(3, current.length + 1)).slice(0, 5));
  const [voiceAt, setVoiceAt] = useState<number | null>(null);
  const keep = lines.map((l) => l.trim()).filter(Boolean);
  const save = useAction(() => api.saveFocus(week, keep), [weekKeys.focus(week)]);
  const setLine = (i: number, v: string) => setLines((l) => l.map((x, j) => (j === i ? v : x)));
  return (
    <Sheet title="Focus this week" onClose={onClose}>
      <p className="sub" style={{ marginTop: 0 }}>The main things everyone should focus on, starting {new Date(week + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}.</p>
      {lines.map((l, i) => (
        <div key={i} className="row" style={{ alignItems: "flex-end" }}>
          <div className="grow"><Field id={`focus-${i}`} label={`Focus ${i + 1}`} value={l} onChange={(v) => setLine(i, v.slice(0, 200))} /></div>
          <MicButton small label={`Say focus ${i + 1}`} onClick={() => setVoiceAt(i)} />
        </div>
      ))}
      {lines.length < 5 && <button className="btn ghost full" onClick={() => setLines((l) => [...l, ""])}>Add another</button>}
      <ErrorNote error={save.error} />
      <button className="btn full" style={{ marginTop: 8 }} disabled={save.isPending}
        onClick={() => save.mutate(undefined, { onSuccess: () => { toast(keep.length ? "Focus set for the week" : "Focus cleared"); onClose(); } })}>{save.isPending ? "Saving…" : "Save"}</button>
      {voiceAt !== null && <SayItSheet title="Say it" hint="For example: “Every leader invites one student to the bonfire.”"
        onUse={(t) => setLine(voiceAt, t.slice(0, 200))} onClose={() => setVoiceAt(null)} />}
    </Sheet>
  );
}

/* ---------------- This week's events ---------------- */

export function WeekEvents() {
  const events = useEvents();
  const today = localDate();
  const end = addDays(today, 6);
  const all = (events.data ?? []).filter((e) => (e.endsOn ?? e.startsOn) >= today);
  const week = all.filter((e) => e.startsOn <= end);
  const list = week.length ? week : all.slice(0, 1);
  if (!list.length) return null;
  return (
    <>
      <h2>{week.length ? "This week" : "Next up"} <Link className="link" to="/calendar">Calendar</Link></h2>
      {list.map((e) => <EventCard key={e.id} e={e} />)}
    </>
  );
}

/* ---------------- Weekly video: pops up until it's watched ---------------- */

const hasVideo = (p: Pack | undefined): p is Pack => !!p && !!(p.videoTitle || p.videoUrl);
const laterKey = (p: Pack) => `kinector-video-later:${p.id}`;

/** Who leaders' questions go to: the main admin, by first name. */
function useAskWho() {
  const members = useMembers();
  const admin = (members.data ?? []).find((m) => m.role === "admin");
  return admin ? firstName(admin.name) : "your staff";
}

export function VideoPrompt({ pack }: { pack: Pack | undefined }) {
  const [open, setOpen] = useState(false);
  const due = hasVideo(pack) && !pack.mine.watched;
  // Pop it up once each visit until it's watched (or they tap "Later").
  useEffect(() => {
    if (due && !sessionStorage.getItem(laterKey(pack))) setOpen(true);
  }, [due, pack?.id]);
  if (!hasVideo(pack)) return null;
  return (
    <>
      {due && (
        <button className="card tap" onClick={() => setOpen(true)}
          style={{ width: "100%", textAlign: "left", background: "var(--accSoft)", borderColor: "var(--acc)" }}>
          <div className="row">
            <span style={{ color: "#d94e22" }}><Icon name="play" size={28} /></span>
            <div className="grow"><div className="ttl">Watch this week's training video</div>
              <div className="meta">{pack.videoTitle || "Training video"} · before {pack.title}</div></div>
            <Icon name="chev" size={18} />
          </div>
        </button>
      )}
      {open && <VideoSheet pack={pack} onClose={() => { if (!pack.mine.watched) sessionStorage.setItem(laterKey(pack), "1"); setOpen(false); }} />}
    </>
  );
}

function VideoSheet({ pack, onClose }: { pack: Pack; onClose: () => void }) {
  const [step, setStep] = useState<"watch" | "ask">(pack.mine.watched ? "ask" : "watch");
  const mark = useAction(() => api.markPack(pack.id, "watched"), [packKeys.packs]);
  const done = () => mark.mutate(undefined, { onSuccess: () => setStep("ask") });
  return (
    <Sheet title={step === "watch" ? "This week's training" : "Any questions?"} onClose={onClose}>
      {step === "watch" ? (
        <>
          <a className="video" href={pack.videoUrl || undefined} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
            <div className="play"><Icon name="play" size={28} /></div>
            <small>Training: {pack.videoTitle || "Video"}</small>
          </a>
          <p className="sub">Watch this before you lead “{pack.title}”. This keeps popping up until you mark it watched.</p>
          <ErrorNote error={mark.error} />
          <button className="btn full" disabled={mark.isPending} onClick={done}>{mark.isPending ? "Saving…" : "✓ I watched it"}</button>
          <button className="btn ghost full" style={{ marginTop: 8 }} onClick={onClose}>Remind me later</button>
        </>
      ) : <AskForm pack={pack} onDone={onClose} />}
    </Sheet>
  );
}

function AskForm({ pack, onDone }: { pack: Pack; onDone: () => void }) {
  const toast = useToast();
  const who = useAskWho();
  const [q, setQ] = useState("");
  const [voice, setVoice] = useState(false);
  const ask = useAction(() => api.askQuestion(pack.id, q.trim()), [weekKeys.questions]);
  return (
    <>
      <p className="sub" style={{ marginTop: 0 }}>Thanks for watching! Anything you're unsure about for “{pack.title}”? Your question goes to {who}.</p>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div className="grow"><Field id="pack-q" label="Your question" value={q} onChange={(v) => setQ(v.slice(0, 2000))} multiline /></div>
        <MicButton small label="Say your question" onClick={() => setVoice(true)} />
      </div>
      <ErrorNote error={ask.error} />
      <button className="btn full" disabled={ask.isPending || !q.trim()}
        onClick={() => ask.mutate(undefined, { onSuccess: () => { toast(`Sent to ${who}`); onDone(); } })}>{ask.isPending ? "Sending…" : `Send to ${who}`}</button>
      <button className="btn ghost full" style={{ marginTop: 8 }} onClick={onDone}>No questions</button>
      {voice && <SayItSheet title="Say your question" hint="Ask anything about this week's guide or video." onUse={setQ} onClose={() => setVoice(false)} />}
    </>
  );
}

/** "Ask a question" button for a pack the leader has already watched. */
export function AskButton({ pack }: { pack: Pack }) {
  const [open, setOpen] = useState(false);
  const who = useAskWho();
  return (
    <>
      <button className="btn line full" style={{ marginTop: 8 }} onClick={() => setOpen(true)}>Ask {who} a question</button>
      {open && <Sheet title="Ask a question" onClose={() => setOpen(false)}><AskForm pack={pack} onDone={() => setOpen(false)} /></Sheet>}
    </>
  );
}

/* ---------------- Staff: questions from leaders ---------------- */

export function QuestionsCard() {
  const { member } = useMe();
  const questions = useQuestions();
  const members = useMembers();
  const nav = useNavigate();
  const toast = useToast();
  const answer = useAction((id: string) => api.markAnswered(id, true), [weekKeys.questions]);
  const reply = useAction((id: string) => api.openDirectChat(id), [chatKeys.list]);
  if (!isStaff(member.role)) return null;
  const open = (questions.data ?? []).filter((q) => !q.answered);
  if (!open.length) return null;
  const who = (id: string) => (members.data ?? []).find((m) => m.id === id);
  return (
    <>
      <h2>Questions from leaders <span className="badge b-o">{open.length}</span></h2>
      <div className="list">
        {open.slice(0, 5).map((q) => (
          <div key={q.id} className="li" style={{ alignItems: "flex-start" }}>
            <Avatar m={who(q.memberId)} />
            <div className="grow">
              <div className="ttl" style={{ fontWeight: 600 }}>{q.body}</div>
              <div className="meta">{who(q.memberId)?.name ?? "A leader"} · about “{q.packTitle}” · {relTime(q.at)}</div>
              <div className="row" style={{ marginTop: 8, gap: 8 }}>
                <button className="btn sm" disabled={reply.isPending || !who(q.memberId)}
                  onClick={() => reply.mutate(q.memberId, { onSuccess: (chatId) => nav(`/chats/${chatId}`) })}>Reply</button>
                <button className="btn line sm" disabled={answer.isPending}
                  onClick={() => answer.mutate(q.id, { onSuccess: () => toast("Marked answered") })}>Mark answered</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
