// The staff assistant: it reads text replies and what the app knows (like students who've
// been missing), and drafts texts and emails. Nothing goes out until staff tap Send.
// Texts send through the app; emails open, filled in, in the person's own email app.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMe, useWords } from "../auth/AuthProvider";
import { api, type Contact, type SmsList } from "../data";
import { textKeys, useAction, useAttendanceSince, useConsents, useContacts, usePhoneBook, useSmsLists, useStudents, useTextThreads } from "../data/hooks";
import { addDays, firstName, formatPhone, isStaff, localDate, relTime } from "../lib/format";
import { cleanDraft, mailtoLink, missingFacts, plainDraft, type Draft } from "../lib/drafts";
import { missingStreak } from "../lib/week";
import { listName } from "../lib/words";
import { ErrorNote, Loading, MicButton } from "../components/bits";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { Field, SayItSheet } from "../voice/flows";

type Channel = "text" | "email";

/** Who a draft is for. A person (one phone and/or email) or whole text lists. */
interface Target {
  label: string; // shown to staff: "Angela Thompson (Ava's parent)"
  toName: string; // first name for the greeting; "" for a group
  aiTo: string; // described for AI
  phone?: string;
  emails: string[];
  lists?: SmsList[];
  about?: string; // the student, when writing to a parent
  facts?: string;
  weeks?: number;
  phoneOk?: boolean; // has said yes to texts
}

export function Assistant() {
  const { member } = useMe();
  const w = useWords();
  const threads = useTextThreads();
  const book = usePhoneBook();
  const contacts = useContacts();
  const consents = useConsents();
  const students = useStudents();
  const nights = useAttendanceSince(addDays(localDate(), -7 * 13));
  const [draft, setDraft] = useState<{ target: Target; channel: Channel; history?: string[] } | null>(null);
  const [compose, setCompose] = useState(false);
  if (!isStaff(member.role)) return <p className="empty">Only staff use the assistant.</p>;
  if (threads.isLoading || contacts.isLoading) return <Loading />;

  const needReply = (threads.data ?? []).filter((t) => t.lastFromThem);
  const byStudent = new Map((contacts.data ?? []).map((c) => [c.studentId, c]));
  const missing = missingStreak(students.data ?? [], nights.data ?? []).slice(0, 6);

  async function replyTo(phone: string) {
    const who = book.get(phone);
    const lines = await api.getTextThread(phone);
    const history = lines.slice(-6).map((l) => `${l.fromThem ? "Them" : "Us"}: ${l.body}`);
    setDraft({
      channel: "text", history,
      target: { label: who ? `${who.name} (${who.about})` : formatPhone(phone.slice(-10)), toName: who?.name ?? "", aiTo: who ? `${who.name}, ${who.about}` : "someone who texted us", phone, emails: [], phoneOk: true },
    });
  }

  function reachOut(c: Contact, weeks: number) {
    const ok = !!c.parentPhone && consents.data?.[c.parentPhone] === "yes";
    const emails = [c.parentEmail, c.parent2Email].filter(Boolean);
    setDraft({
      channel: ok || !emails.length ? "text" : "email",
      target: {
        label: `${c.parentName || "Parent"} (${firstName(c.name)}'s parent)`, toName: c.parentName, aiTo: `${c.parentName || "a parent"}, parent of ${c.name} (grade ${c.grade || "?"})`,
        phone: c.parentPhone || undefined, emails, about: c.name, weeks, facts: missingFacts(c.name, weeks), phoneOk: ok,
      },
    });
  }

  return (
    <>
      <h1>Assistant</h1>
      <p className="sub">I draft texts and emails for you. Nothing goes out until you tap Send.</p>

      <button className="card tap" style={{ width: "100%", textAlign: "left" }} onClick={() => setCompose(true)}>
        <div className="row">
          <span style={{ fontSize: 26 }} aria-hidden>✨</span>
          <div className="grow"><div className="ttl">Write something</div>
            <div className="meta">Say who it's for and what you want to say. I'll write the text or email.</div></div>
          <Icon name="chev" size={18} />
        </div>
      </button>

      <h2>Needs a reply {needReply.length > 0 && <span className="badge b-o">{needReply.length}</span>}</h2>
      <div className="list">
        {needReply.length ? needReply.slice(0, 8).map((t) => {
          const who = book.get(t.phone);
          return (
            <div key={t.phone} className="li" style={{ alignItems: "flex-start" }}>
              <div className="grow">
                <div className="ttl">{who?.name ?? formatPhone(t.phone.slice(-10))} <span className="meta">· {who?.about ?? "not in your list"}</span></div>
                <div className="meta">“{t.lastBody}” · {relTime(t.lastAt)}</div>
                <div className="row" style={{ marginTop: 8, gap: 8 }}>
                  <button className="btn sm" onClick={() => void replyTo(t.phone)}>Draft a reply</button>
                  <Link className="btn line sm" to={`/texts/to/${t.phone}`}>Open</Link>
                </div>
              </div>
            </div>
          );
        }) : <div className="li meta">You're all caught up on text replies.</div>}
      </div>

      <h2>Reach out</h2>
      <div className="list">
        {missing.length ? missing.map(({ student, missed }) => {
          const c = byStudent.get(student.id);
          const can = !!c && (!!c.parentPhone || !!c.parentEmail || !!c.parent2Email);
          return (
            <div key={student.id} className="li" style={{ alignItems: "flex-start" }}>
              <div className="grow">
                <div className="ttl">{student.name}</div>
                <div className="meta">Missed the last {missed} weeks{c?.parentName ? ` · parent: ${c.parentName}` : ""}</div>
                <div className="row" style={{ marginTop: 8, gap: 8 }}>
                  {can ? <button className="btn sm" onClick={() => reachOut(c!, missed)}>Draft a note to their {w.families === "parents" ? "parent" : "family"}</button>
                    : <Link className="btn line sm" to="/texts/families">Add their family's number</Link>}
                </div>
              </div>
            </div>
          );
        }) : <div className="li meta">No one has been missing lately.</div>}
      </div>

      {draft && <DraftSheet {...draft} onClose={() => setDraft(null)} />}
      {compose && <ComposeSheet onClose={() => setCompose(false)} onPick={(target, channel) => { setCompose(false); setDraft({ target, channel }); }} />}
    </>
  );
}

/* ---------------- Pick who it's for ---------------- */

function ComposeSheet({ onClose, onPick }: { onClose: () => void; onPick: (t: Target, c: Channel) => void }) {
  const lists = useSmsLists();
  const contacts = useContacts();
  const consents = useConsents();
  const type = useMe().church.type;
  const w = useWords();
  const [q, setQ] = useState("");
  const [channel, setChannel] = useState<Channel>("text");
  const found = q.trim().length < 2 ? [] : (contacts.data ?? []).filter((c) =>
    [c.name, c.parentName, c.parent2Name].some((n) => n.toLowerCase().includes(q.trim().toLowerCase()))).slice(0, 6);
  const emailsFor = (pick: SmsList[]) => {
    const parents = pick.some((l) => l.includes("parents"));
    return parents ? [...new Set((contacts.data ?? []).flatMap((c) => [c.parentEmail, c.parent2Email]).filter(Boolean))] : [];
  };
  const listTarget = (l: SmsList): Target => ({
    label: listName(l, type), toName: "", aiTo: `everyone on the "${listName(l, type)}" list (a group message)`, lists: [l], emails: emailsFor([l]),
  });
  const parentTarget = (c: Contact): Target => ({
    label: `${c.parentName || "Parent"} (${firstName(c.name)}'s parent)`, toName: c.parentName, aiTo: `${c.parentName || "a parent"}, parent of ${c.name}`,
    phone: c.parentPhone || undefined, emails: [c.parentEmail, c.parent2Email].filter(Boolean), about: c.name,
    phoneOk: !!c.parentPhone && consents.data?.[c.parentPhone] === "yes",
  });
  const studentTarget = (c: Contact): Target => ({
    label: `${c.name} (grade ${c.grade || "?"})`, toName: c.name, aiTo: `${c.name}, a student in grade ${c.grade || "?"}`,
    phone: c.studentPhone || undefined, emails: [], phoneOk: !!c.studentPhone && consents.data?.[c.studentPhone] === "yes",
  });
  return (
    <Sheet title="Write something" onClose={onClose}>
      <div className="field"><label>Send it as</label>
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="chip" aria-pressed={channel === "text"} onClick={() => setChannel("text")}>Text</button>
          <button type="button" className="chip" aria-pressed={channel === "email"} onClick={() => setChannel("email")}>Email</button>
        </div></div>
      <div className="field"><label>To a whole list</label>
        <div className="list">
          {(lists.data ?? []).filter((l) => channel === "text" || l.list.includes("parents")).map((l) => (
            <button key={l.list} className="li" style={{ width: "100%", textAlign: "left" }} onClick={() => onPick(listTarget(l.list), channel)}>
              <div className="grow"><div className="ttl">{listName(l.list, type)}</div>
                <div className="meta">{channel === "text" ? `${l.ready} can get texts` : `${emailsFor([l.list]).length} have an email`}</div></div>
              <Icon name="chev" size={18} />
            </button>
          ))}
        </div></div>
      <div className="field"><label htmlFor="as-find">Or one person</label>
        <input id="as-find" value={q} placeholder={`Name of a ${w.people.replace(/s$/, "")} or ${w.families.replace(/s$/, "")}`} onChange={(e) => setQ(e.target.value)} /></div>
      {found.length > 0 && (
        <div className="list">
          {found.flatMap((c) => [
            <button key={c.studentId + "p"} className="li" style={{ width: "100%", textAlign: "left" }} onClick={() => onPick(parentTarget(c), channel)}>
              <div className="grow"><div className="ttl">{c.parentName || "Parent"}</div><div className="meta">{firstName(c.name)}'s parent</div></div><Icon name="chev" size={18} />
            </button>,
            channel === "text" && c.studentPhone ? (
              <button key={c.studentId + "s"} className="li" style={{ width: "100%", textAlign: "left" }} onClick={() => onPick(studentTarget(c), channel)}>
                <div className="grow"><div className="ttl">{c.name}</div><div className="meta">Student · grade {c.grade || "?"}</div></div><Icon name="chev" size={18} />
              </button>) : null,
          ])}
        </div>
      )}
    </Sheet>
  );
}

/* ---------------- Draft, edit, send ---------------- */

function DraftSheet({ target, channel: start, history, onClose }: { target: Target; channel: Channel; history?: string[]; onClose: () => void }) {
  const { member, church } = useMe();
  const toast = useToast();
  const [channel, setChannel] = useState<Channel>(start);
  const [said, setSaid] = useState("");
  const [voice, setVoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [aiNote, setAiNote] = useState("");
  const [d, setD] = useState<Draft | null>(null);
  const canText = !!target.lists?.length || (!!target.phone && target.phoneOk !== false);
  const canEmail = target.emails.length > 0;

  async function write() {
    setBusy(true);
    const fallback = plainDraft({ channel, toName: target.toName, from: member.name, org: church.name, said, about: target.about, weeks: target.weeks });
    let out: Record<string, unknown> | null = null;
    try {
      out = await api.summarize("draft", said.trim() || (history?.length ? "Write a reply to their last text." : "Write a kind check-in."), {
        channel, to: target.aiTo, facts: target.facts, history,
      });
    } catch { /* plain draft below */ }
    setAiNote(out ? "" : "AI isn't connected yet, so this is a simple starting draft. Change anything you like.");
    setD(cleanDraft(out, fallback));
    setBusy(false);
  }

  const send = useAction(async () => {
    if (!d) return;
    if (target.lists?.length) await api.sendText({ body: d.body, lists: target.lists, sendAt: null });
    else if (target.phone) await api.textPerson(target.phone, d.body);
  }, [textKeys.threads, textKeys.sent, textKeys.lists, ...(target.phone ? [textKeys.thread(target.phone)] : [])]);

  return (
    <Sheet title={`To ${target.label}`} onClose={onClose}>
      <div className="row" style={{ gap: 6, marginBottom: 10 }}>
        <button type="button" className="chip" aria-pressed={channel === "text"} disabled={!canText} onClick={() => { setChannel("text"); setD(null); }}>Text</button>
        <button type="button" className="chip" aria-pressed={channel === "email"} disabled={!canEmail} onClick={() => { setChannel("email"); setD(null); }}>Email</button>
      </div>
      {channel === "text" && !canText && <p className="note">{target.phone ? "This number hasn't said yes to texts yet." : "There's no cell number for them."}{canEmail ? " You can email instead." : ""}</p>}
      {channel === "email" && !canEmail && <p className="note">No email on file. Add one in Family numbers.</p>}
      {target.facts && <p className="meta" style={{ marginTop: 0 }}>What I know: {target.facts}.</p>}
      {history?.length ? <div className="card" style={{ fontSize: 14 }}>{history.slice(-3).map((h, i) => <div key={i}>{h}</div>)}</div> : null}

      {!d ? (
        <>
          <div className="row" style={{ alignItems: "flex-end" }}>
            <div className="grow"><Field id="as-said" label="What do you want to say? (optional)" value={said} onChange={setSaid} multiline /></div>
            <MicButton small label="Say it" onClick={() => setVoice(true)} />
          </div>
          <button className="btn full" disabled={busy || (channel === "text" ? !canText : !canEmail)} onClick={write}>{busy ? "Writing…" : "✨ Write it for me"}</button>
        </>
      ) : (
        <>
          {aiNote && <p className="note">{aiNote}</p>}
          {channel === "email" && <Field id="as-subj" label="Subject" value={d.subject} onChange={(v) => setD({ ...d, subject: v })} />}
          <Field id="as-body" label={channel === "email" ? "Email" : "Text"} value={d.body} onChange={(v) => setD({ ...d, body: v })} multiline />
          {channel === "text" && <p className="meta" style={{ marginTop: -6 }}>{d.body.length} characters</p>}
          <ErrorNote error={send.error} />
          {channel === "text" ? (
            <button className="btn full" disabled={send.isPending || !d.body.trim()}
              onClick={() => send.mutate(undefined, { onSuccess: () => { toast("Text sent"); onClose(); } })}>{send.isPending ? "Sending…" : "Send text"}</button>
          ) : (
            <a className="btn full" href={mailtoLink(target.emails, d)} onClick={() => toast("Opening your email app")} style={{ textAlign: "center", textDecoration: "none" }}>
              Open in my email ({target.emails.length} {target.emails.length === 1 ? "person" : "people"})</a>
          )}
          <button className="btn ghost full" style={{ marginTop: 8 }} onClick={() => setD(null)}>Write it differently</button>
        </>
      )}
      {voice && <SayItSheet title="What do you want to say?" hint="For example: “Let them know we miss him and invite him to the bonfire Saturday.”" onUse={setSaid} onClose={() => setVoice(false)} />}
    </Sheet>
  );
}
