// Group texts: staff text students and parents (who never need the app),
// read their replies, and text them back. Only staff can open these screens.
import { isNativeApp } from "../lib/native";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useMe, useWords } from "../auth/AuthProvider";
import { api, type Consent, type Contact, type SmsList } from "../data";
import {
  textKeys, useAction, useConsents, useTextUsage, useContacts, usePhoneBook, useSentTexts, useSmsLists, useTextingReady, useTextThread, useTextThreads,
} from "../data/hooks";
import { formatPhone, isStaff, normalizePhone, relTime, whenLabel } from "../lib/format";
import { groupTextBody, inQuietHours, parseContacts, segments } from "../lib/texting";
import { listName, listsFor } from "../lib/words";
import { BackButton, ErrorNote, Loading, MicButton } from "../components/bits";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { SayItSheet } from "../voice/flows";

function StaffOnly({ children }: { children: React.ReactNode }) {
  const { member } = useMe();
  if (!isStaff(member.role)) return <><h1>Group texts</h1><p className="sub">Only staff can send group texts.</p></>;
  return <>{children}</>;
}

const allTextKeys = [textKeys.sent, textKeys.lists, textKeys.threads, textKeys.usage];

/* ---------------- Send a group text ---------------- */

export function Texts() {
  return <StaffOnly><TextsInner /></StaffOnly>;
}

function TextsInner() {
  const me = useMe();
  const { church } = me;
  const w = useWords();
  const toast = useToast();
  const ready = useTextingReady();
  const usage = useTextUsage();
  const LISTS = listsFor(church.type);
  const lists = useSmsLists();
  const sent = useSentTexts();
  const threads = useTextThreads();
  const [to, setTo] = useState<SmsList[]>(() => [listsFor(church.type).find((l) => l.endsWith("parents"))!]);
  const [text, setText] = useState("");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [at, setAt] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [voice, setVoice] = useState(false);

  const picked = (lists.data ?? []).filter((l) => to.includes(l.list));
  // A phone on two picked lists (a parent with kids in HS and MS) only gets one text; this is the most it can be.
  const reach = picked.reduce((a, l) => a + l.ready, 0);
  const notYet = picked.reduce((a, l) => a + l.total - l.ready - l.optedOut, 0);
  const full = groupTextBody(church.name, text);
  const segs = segments(full);
  const sendAt = when === "later" && at ? new Date(at) : null;
  const quiet = inQuietHours(sendAt ?? new Date());
  const unread = (threads.data ?? []).reduce((a, t) => a + t.unread, 0);
  const left = usage.data ? Math.max(0, usage.data.allowance - usage.data.used) : Infinity;
  const need = reach * segs;
  const noTexts = usage.data?.allowance === 0;
  const tooMany = need > left;

  const send = useAction(() => api.sendText({ body: text.trim(), lists: to, sendAt: sendAt?.toISOString() ?? null }), allTextKeys);
  const cancel = useAction((id: string) => api.cancelText(id), allTextKeys);

  function doSend() {
    send.mutate(undefined, {
      onSuccess: (r) => {
        setConfirm(false);
        setText("");
        const later = new Date(r.sendAt).getTime() > Date.now() + 60_000;
        toast(later ? `Scheduled for ${whenLabel(r.sendAt)}` : `Sent to ${r.recipients} people`);
      },
    });
  }

  return (
    <>
      <h1>Group texts</h1>
      <p className="sub">Text {w.people} and {w.families}. They don't need the app.</p>
      {ready.data && !ready.data.ready && (
        <div className="card urgent"><div className="ttl">Texting isn't connected yet</div>
          <div className="meta">Your {w.org} needs a texting number from Twilio. The setup steps are in the app's instructions (README). You can still add families now.</div></div>
      )}
      {noTexts && (
        <div className="card urgent"><div className="ttl">{isNativeApp ? "Group texts aren't on for your team" : "Group texts come with the Growth plan"}</div>
          <div className="meta">Texts reach {w.people} and {w.families} who don't have the app. You can still message everyone who has the app in Chats.</div>
          {!isNativeApp && me.member.role === "admin" && <Link to="/plans" className="btn ghost sm" style={{ marginTop: 8, display: "inline-block" }}>See plans</Link>}</div>
      )}
      {usage.data && !noTexts && (
        <p className="note" style={{ marginTop: -4 }}>{usage.data.used.toLocaleString()} of {usage.data.allowance.toLocaleString()} texts used this month · resets on the 1st</p>
      )}
      <div className="tiles">
        <Link className="tile" to="/texts/replies"><span>Replies</span><b>{threads.data?.length ?? "–"}</b>
          <em style={{ color: unread ? "var(--red)" : undefined }} className={unread ? "" : "meta"}>{unread ? `${unread} unread` : "All read"}</em></Link>
        <Link className="tile" to="/texts/families"><span>Families</span><b>{(lists.data ?? []).filter((l) => l.list.endsWith("parents")).reduce((a, l) => a + l.total, 0) || "–"}</b>
          <em className="meta">{w.families} numbers</em></Link>
      </div>

      <h2>Send to</h2>
      {lists.isLoading ? <Loading /> : (
        <div className="list">
          {LISTS.map((id) => {
            const l = lists.data?.find((x) => x.list === id);
            const on = to.includes(id);
            return (
              <button key={id} className="li" aria-pressed={on} onClick={() => { setConfirm(false); setTo(on ? to.filter((x) => x !== id) : [...to, id]); }}>
                <span className={`check ${on ? "on" : ""}`}>{on && <Icon name="check" />}</span>
                <div className="grow"><div className="ttl">{listName(id, church.type)}</div>
                  <div className="meta">{l ? `${l.ready} can get texts · ${l.total - l.ready - l.optedOut} need permission${l.optedOut ? ` · ${l.optedOut} said stop` : ""}` : ""}</div></div>
              </button>
            );
          })}
        </div>
      )}
      <ErrorNote error={lists.error} />

      <div className="field" style={{ marginTop: 14 }}><label htmlFor="sms-text">Message</label>
        <textarea id="sms-text" maxLength={600} value={text} placeholder="Type it, or tap the mic and say it"
          onChange={(e) => { setText(e.target.value); setConfirm(false); }} /></div>
      <div className="row" style={{ margin: "-4px 0 12px" }}>
        <MicButton small label="Say the text" onClick={() => setVoice(true)} />
        <div className="grow meta">{full.length} characters · {segs} text{segs > 1 ? "s" : ""} each</div>
      </div>
      <div className="field"><label htmlFor="sms-when">When</label>
        <select id="sms-when" value={when} onChange={(e) => { setWhen(e.target.value as "now" | "later"); setConfirm(false); }}>
          <option value="now">Send now</option><option value="later">Pick a time</option>
        </select></div>
      {when === "later" && (
        <div className="field"><label htmlFor="sms-at">Send at</label>
          <input id="sms-at" type="datetime-local" value={at} onChange={(e) => { setAt(e.target.value); setConfirm(false); }} /></div>
      )}

      <h2>Preview</h2>
      <div className="msg"><div className="bub" style={{ maxWidth: "100%" }}>{full}</div></div>
      <p className="note">
        {quiet ? "It's quiet hours then, so this will go out at 8 AM. " : ""}
        Texts go out between 8 AM and 8 PM. Replies come back to Replies. Anyone who texts STOP is removed automatically.
      </p>
      <ErrorNote error={send.error} />
      {tooMany && !noTexts && reach > 0 && text.trim() && (
        <p className="note" style={{ color: "var(--red)" }}>This needs {need.toLocaleString()} texts, but you have {left.toLocaleString()} left this month. Pick fewer lists or shorten the message.</p>
      )}
      {confirm ? (
        <div className="card" style={{ borderColor: "var(--pri)" }}>
          <div className="ttl">{when === "later" ? "Schedule" : "Send"} to {reach} {reach === 1 ? "person" : "people"}?</div>
          <div className="meta">{notYet ? `${notYet} on these lists haven't given permission yet and won't get it.` : "Everyone on these lists has given permission."}</div>
          {usage.data && <div className="meta">Uses {need.toLocaleString()} of your {left.toLocaleString()} texts left this month.</div>}
          <div className="btns" style={{ marginTop: 10 }}>
            <button className="btn" disabled={send.isPending} onClick={doSend}>{send.isPending ? "Sending…" : "Yes, send"}</button>
            <button className="btn line" onClick={() => setConfirm(false)}>Not yet</button>
          </div>
        </div>
      ) : (
        <button className="btn full" disabled={!to.length || !text.trim() || (when === "later" && !at) || !reach || tooMany} onClick={() => setConfirm(true)}>
          {when === "later" ? "Schedule" : "Send"} to {reach} {reach === 1 ? "person" : "people"}
        </button>
      )}
      {api.mode === "demo" && <p className="note center">Demo: no real texts are sent.</p>}

      <h2>Sent</h2>
      {sent.isLoading ? <Loading /> : (sent.data ?? []).length ? sent.data!.map((m) => (
        <div className="card" key={m.id}>
          <div className="row"><div className="grow ttl" style={{ fontSize: 15 }}>{m.lists.map((l) => listName(l, church.type)).join(" + ")}</div>
            <span className="meta">{whenLabel(m.sendAt)}</span></div>
          <p style={{ margin: "6px 0" }}>{m.body}</p>
          <div className="row">
            <div className="grow meta">{m.status === "scheduled" ? "Scheduled" : m.status === "canceled" ? "Canceled" : m.status === "sending" ? "Sending…"
              : m.status === "failed" ? "Didn't send" : `${m.delivered} of ${m.recipients} delivered${m.failed ? ` · ${m.failed} failed` : ""}`}</div>
            {m.status === "scheduled" && <button className="btn line sm" disabled={cancel.isPending} onClick={() => cancel.mutate(m.id)}>Cancel</button>}
          </div>
        </div>
      )) : <p className="sub">Nothing sent yet.</p>}

      {voice && <SayItSheet title="Say the text" hint={`Say what you want ${w.people} or ${w.families} to know.`} onClose={() => setVoice(false)}
        onUse={(t) => { setText(t); setConfirm(false); }} />}
    </>
  );
}

/* ---------------- Replies ---------------- */

export function TextReplies() {
  return <StaffOnly><RepliesInner /></StaffOnly>;
}

function RepliesInner() {
  const threads = useTextThreads();
  const book = usePhoneBook();
  return (
    <>
      <BackButton to="/texts" />
      <h1>Replies</h1>
      <p className="sub">When someone texts back, it shows up here.</p>
      {threads.isLoading ? <Loading /> : (threads.data ?? []).length ? (
        <div className="list">
          {threads.data!.map((t) => {
            const who = book.get(t.phone);
            return (
              <Link key={t.phone} className="li" to={`/texts/to/${t.phone}`}>
                <div className="grow">
                  <div className="ttl">{who?.name ?? formatPhone(t.phone.slice(-10))}{t.unread ? <span className="badge b-o" style={{ marginLeft: 6 }}>{t.unread} new</span> : null}</div>
                  <div className="meta">{who ? `${who.about} · ` : ""}{t.lastFromThem ? "" : "You: "}{t.lastBody.slice(0, 70)}</div>
                </div>
                <span className="meta">{relTime(t.lastAt)}</span>
              </Link>
            );
          })}
        </div>
      ) : <p className="sub">No replies yet.</p>}
      <ErrorNote error={threads.error} />
    </>
  );
}

export function TextThreadView() {
  return <StaffOnly><ThreadInner /></StaffOnly>;
}

function ThreadInner() {
  const words = useWords();
  const { phone = "" } = useParams();
  const thread = useTextThread(phone);
  const consents = useConsents();
  const book = usePhoneBook();
  const toast = useToast();
  const who = book.get(phone);
  const [text, setText] = useState("");
  const [voice, setVoice] = useState(false);
  const reply = useAction((body: string) => api.textPerson(phone, body), [textKeys.thread(phone), textKeys.threads]);
  const read = useAction(() => api.markThreadRead(phone), [textKeys.threads]);
  const consent = consents.data?.[phone];

  useEffect(() => {
    read.mutate(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone]);

  return (
    <>
      <BackButton to="/texts/replies" />
      <h1>{who?.name ?? formatPhone(phone.slice(-10))}</h1>
      <p className="sub">{who ? `${who.about} · ` : ""}{formatPhone(phone.slice(-10))} · <ConsentBadge c={consent} /></p>
      {thread.isLoading ? <Loading /> : (thread.data ?? []).map((l) => (
        <div key={l.id} className={`msg ${l.fromThem ? "" : "me"}`}>
          <div className="bub"><div className="who">{l.fromThem ? (who?.name.split(" ")[0] ?? "Them") : "You"} · {relTime(l.at)}{!l.fromThem && l.status === "failed" ? " · didn't send" : ""}</div>{l.body}</div>
        </div>
      ))}
      <ErrorNote error={thread.error ?? reply.error} />
      {consent === "stopped" ? <p className="note">This number texted STOP. You can't text them until they text START.</p> : (
        <form className="row" style={{ marginTop: 8 }} onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) reply.mutate(text.trim(), { onSuccess: () => { setText(""); toast("Text sent"); } });
        }}>
          <input className="grow" aria-label="Text back" value={text} onChange={(e) => setText(e.target.value)}
            style={{ border: "1.5px solid var(--line)", background: "var(--card)", borderRadius: 99, padding: "12px 16px", fontSize: 16 }}
            placeholder="Text back" />
          <button className="btn sm" disabled={!text.trim() || reply.isPending}>Send</button>
          <MicButton small label="Say your reply" onClick={() => setVoice(true)} />
        </form>
      )}
      <p className="note">They get this as a normal text from your {words.org}'s number.</p>
      {voice && <SayItSheet title="Say your reply" hint={`Say what you want to text ${who?.name.split(" ")[0] ?? "them"}.`} onClose={() => setVoice(false)}
        onUse={(t) => reply.mutate(t, { onSuccess: () => toast("Text sent") })} />}
    </>
  );
}

function ConsentBadge({ c }: { c: Consent | undefined }) {
  if (c === "yes") return <span className="badge b-g">Can get texts</span>;
  if (c === "stopped") return <span className="badge b-r">Said stop</span>;
  return <span className="badge b-y">Needs permission</span>;
}

/* ---------------- Families (phone numbers and permission) ---------------- */

/** Staff: everyone, and they can edit. Coordinators: their group. Leaders: their own students, if staff approved. */
export function Families() {
  const { member } = useMe();
  const staff = isStaff(member.role);
  if (!staff && member.role !== "coordinator" && !member.canSeeContacts) {
    return <><BackButton to="/more" /><h1>Family phone numbers</h1><p className="sub">Ask staff if you need a family's number.</p></>;
  }
  return <FamiliesInner staff={staff} />;
}

function FamiliesInner({ staff }: { staff: boolean }) {
  const { member } = useMe();
  const words = useWords();
  const contacts = useContacts();
  const consents = useConsents();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Contact | null>(null);
  const [importing, setImporting] = useState(false);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (contacts.data ?? []).filter((c) => !s || [c.name, c.parentName, c.parent2Name].some((n) => n.toLowerCase().includes(s)));
  }, [contacts.data, q]);
  const c = consents.data ?? {};

  return (
    <>
      <BackButton to={staff ? "/texts" : "/more"} />
      <h1>{staff ? "Families" : "Family phone numbers"}</h1>
      <p className="sub">{staff ? `Phone numbers for your ${words.people} and their ${words.families}. Coordinators see their own group's; leaders only if you approve them on their profile.`
        : member.role === "coordinator" ? "Numbers for your group. Please keep these private." : `Your ${words.people}' numbers. Staff approved you to see these. Please keep them private.`}</p>
      {staff && <div className="btns" style={{ marginBottom: 12 }}>
        <button className="btn" onClick={() => setImporting(true)}><Icon name="plus" size={18} /> Add many at once</button>
      </div>}
      <div className="field"><label htmlFor="fam-q">Find someone</label>
        <input id="fam-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name" /></div>
      {contacts.isLoading ? <Loading /> : (
        <div className="list">
          {list.map((x) => !staff ? <ReadOnlyFamily key={x.studentId} c={x} /> : (
            <button key={x.studentId} className="li" onClick={() => setEdit(x)}>
              <div className="grow">
                <div className="ttl">{x.name} <span className="meta">· {x.grade ? `grade ${x.grade}` : "no grade"}</span></div>
                <div className="meta">
                  {x.studentPhone ? <>Student <Dot c={c[x.studentPhone]} /></> : "No student number"}
                  {" · "}{x.parentPhone ? <>{x.parentName || "Parent"} <Dot c={c[x.parentPhone]} /></> : "No parent number"}
                  {x.parent2Phone ? <>{" · "}{x.parent2Name || "Parent"} <Dot c={c[x.parent2Phone]} /></> : null}
                </div>
              </div>
              <Icon name="chev" size={18} />
            </button>
          ))}
          {!list.length && <div className="li">No one matches.</div>}
        </div>
      )}
      {staff && <p className="note"><Dot c="yes" /> can get texts · <Dot c={undefined} /> needs permission · <Dot c="stopped" /> texted STOP</p>}
      <ErrorNote error={contacts.error} />
      {edit && <EditFamily contact={edit} consents={c} onClose={() => setEdit(null)} />}
      {importing && <ImportSheet onClose={() => setImporting(false)} />}
    </>
  );
}

function ReadOnlyFamily({ c }: { c: Contact }) {
  const call = (p: string, label: string) => p
    ? <a href={`tel:+${p}`} style={{ marginRight: 12 }}>{label} {formatPhone(p.slice(-10))}</a> : null;
  return (
    <div className="li" style={{ display: "block" }}>
      <div className="ttl">{c.name} <span className="meta">· {c.grade ? `grade ${c.grade}` : ""}</span></div>
      <div className="meta">
        {call(c.studentPhone, "Student")}
        {call(c.parentPhone, c.parentName || "Parent")}
        {call(c.parent2Phone, c.parent2Name || "Parent")}
        {!c.studentPhone && !c.parentPhone && !c.parent2Phone && "No numbers yet"}
      </div>
    </div>
  );
}

function Dot({ c }: { c: Consent | undefined }) {
  const color = c === "yes" ? "var(--grn)" : c === "stopped" ? "var(--red)" : "var(--yel)";
  const label = c === "yes" ? "can get texts" : c === "stopped" ? "said stop" : "needs permission";
  return <span role="img" aria-label={label} style={{ display: "inline-block", width: 9, height: 9, borderRadius: 9, background: color, verticalAlign: "middle" }} />;
}

function EditFamily({ contact, consents, onClose }: { contact: Contact; consents: Record<string, Consent>; onClose: () => void }) {
  const toast = useToast();
  const [f, setF] = useState(() => ({
    ...contact,
    studentPhone: contact.studentPhone ? formatPhone(contact.studentPhone.slice(-10)) : "",
    parentPhone: contact.parentPhone ? formatPhone(contact.parentPhone.slice(-10)) : "",
    parent2Phone: contact.parent2Phone ? formatPhone(contact.parent2Phone.slice(-10)) : "",
  }));
  const phones = { studentPhone: normalizePhone(f.studentPhone), parentPhone: normalizePhone(f.parentPhone), parent2Phone: normalizePhone(f.parent2Phone) };
  const [ok, setOk] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(Object.values(phones).filter(Boolean).map((p) => [p, consents[p] === "yes"])));
  const badEmail = (e: string) => !!e.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.trim());
  const bad = Object.values(phones).some((p) => p && p.length < 11) || badEmail(f.parentEmail) || badEmail(f.parent2Email);

  const save = useAction(async () => {
    await api.saveContact({ ...f, name: f.name.trim(), grade: f.grade.trim(), ...phones });
    for (const p of Object.values(phones)) {
      if (!p || consents[p] === "stopped") continue;
      const want = !!ok[p];
      if (want !== (consents[p] === "yes")) await api.setConsent(p, want);
    }
  }, [textKeys.contacts, textKeys.consents, textKeys.lists, ["students"]]);

  const phoneField = (key: "studentPhone" | "parentPhone" | "parent2Phone", label: string) => {
    const p = phones[key];
    const stopped = !!p && consents[p] === "stopped";
    return (
      <>
        <div className="field"><label htmlFor={`fam-${key}`}>{label}</label>
          <input id={`fam-${key}`} type="tel" inputMode="tel" value={f[key]} placeholder="(555) 123-4567"
            onChange={(e) => setF({ ...f, [key]: formatPhone(e.target.value) })} /></div>
        {p.length >= 11 && (stopped
          ? <p className="note" style={{ marginTop: -6 }}>This number texted STOP. Only they can turn texts back on, by texting START.</p>
          : <label className="row" style={{ marginTop: -6, marginBottom: 12, fontSize: 15 }}>
              <input type="checkbox" checked={!!ok[p]} onChange={(e) => setOk({ ...ok, [p]: e.target.checked })} /> Has said yes to getting texts
            </label>)}
      </>
    );
  };

  return (
    <Sheet title={contact.name} onClose={onClose}>
      <div className="field"><label htmlFor="fam-name">Student name</label>
        <input id="fam-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
      <div className="field"><label htmlFor="fam-grade">Grade</label>
        <input id="fam-grade" inputMode="numeric" value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value })} placeholder="9" /></div>
      {phoneField("studentPhone", "Student's cell")}
      <div className="field"><label htmlFor="fam-pn">Parent name</label>
        <input id="fam-pn" value={f.parentName} onChange={(e) => setF({ ...f, parentName: e.target.value })} /></div>
      {phoneField("parentPhone", "Parent's cell")}
      <div className="field"><label htmlFor="fam-pe">Parent's email (optional)</label>
        <input id="fam-pe" type="email" inputMode="email" value={f.parentEmail} onChange={(e) => setF({ ...f, parentEmail: e.target.value })} /></div>
      <div className="field"><label htmlFor="fam-p2n">Second parent (optional)</label>
        <input id="fam-p2n" value={f.parent2Name} onChange={(e) => setF({ ...f, parent2Name: e.target.value })} /></div>
      {phoneField("parent2Phone", "Second parent's cell")}
      <div className="field"><label htmlFor="fam-p2e">Second parent's email (optional)</label>
        <input id="fam-p2e" type="email" inputMode="email" value={f.parent2Email} onChange={(e) => setF({ ...f, parent2Email: e.target.value })} /></div>
      <ErrorNote error={save.error} />
      <button className="btn full" disabled={save.isPending || !f.name.trim() || bad}
        onClick={() => save.mutate(undefined, { onSuccess: () => { toast("Saved"); onClose(); } })}>
        {save.isPending ? "Saving…" : "Save"}
      </button>
    </Sheet>
  );
}

const SAMPLE = "Student name, Grade, Student cell, Parent name, Parent cell\nJake Morris, 9, 555-201-3344, Karen Morris, 555-201-9988";

function ImportSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [consent, setConsent] = useState(false);
  const parsed = useMemo(() => parseContacts(text), [text]);
  const run = useAction(() => api.importContacts(parsed.rows, consent), [textKeys.contacts, textKeys.consents, textKeys.lists, ["students"]]);
  return (
    <Sheet title="Add families" onClose={onClose}>
      <p className="sub">Copy rows from a spreadsheet or sign-up form and paste them here. One student per line:
        name, grade, student cell, parent name, parent cell.</p>
      <div className="field"><label htmlFor="imp-text">Paste here</label>
        <textarea id="imp-text" style={{ minHeight: 140, fontSize: 14 }} value={text} onChange={(e) => setText(e.target.value)} placeholder={SAMPLE} /></div>
      {text.trim() && (
        <p className="note">{parsed.rows.length} student{parsed.rows.length === 1 ? "" : "s"} ready
          {parsed.skipped.length ? ` · ${parsed.skipped.length} line${parsed.skipped.length === 1 ? "" : "s"} skipped (check the phone numbers): ${parsed.skipped.slice(0, 2).join(" / ")}` : ""}</p>
      )}
      <label className="row" style={{ fontSize: 15, marginBottom: 12, alignItems: "flex-start" }}>
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ marginTop: 4 }} />
        <span>These people said yes to getting texts from us (for example, on a sign-up or permission form).</span>
      </label>
      <p className="note">Students already on the roster are matched by name and their numbers are filled in. Anyone who texted STOP stays opted out.</p>
      <ErrorNote error={run.error} />
      <button className="btn full" disabled={!parsed.rows.length || run.isPending}
        onClick={() => run.mutate(undefined, { onSuccess: (r) => { toast(`Added ${r.added}, updated ${r.updated}`); onClose(); } })}>
        {run.isPending ? "Adding…" : `Add ${parsed.rows.length || ""} student${parsed.rows.length === 1 ? "" : "s"}`}
      </button>
    </Sheet>
  );
}

/** Unread replies, for the badge on Home. Only staff load them. */
export function useUnreadTexts() {
  const { member } = useMe();
  const staff = isStaff(member.role);
  const threads = useQuery({ queryKey: textKeys.threads, queryFn: api.listTextThreads, enabled: staff, refetchInterval: staff ? 30_000 : false });
  return (threads.data ?? []).reduce((a, t) => a + t.unread, 0);
}
