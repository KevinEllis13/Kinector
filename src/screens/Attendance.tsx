import { useEffect, useMemo, useState } from "react";
import { useMe } from "../auth/AuthProvider";
import { api, type Member } from "../data";
import { attKeys, useAction, useAttendanceSince, useMembers, useStudents } from "../data/hooks";
import { addDays, dayLabel, firstName, isOversight, localDate } from "../lib/format";
import { missingStreak, weeklyTotals } from "../lib/week";
import { ErrorNote, Loading } from "../components/bits";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { SaidFooter, VoiceSheet } from "../voice/VoiceSheet";

/** The most recent Wednesday on or before today (the usual gathering night). */
const lastGathering = () => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() - 3 + 7) % 7));
  return localDate(d);
};
const since = () => addDays(localDate(), -7 * 13);

export function Attendance() {
  const { member } = useMe();
  return isOversight(member.role) ? <AttendanceDashboard /> : <TakeAttendance leaderId={member.id} title={member.title} />;
}

/* ---------------- Take attendance for one small group ---------------- */

function TakeAttendance({ leaderId, title, onSaved }: { leaderId: string; title: string; onSaved?: () => void }) {
  const students = useStudents();
  const history = useAttendanceSince(since());
  const toast = useToast();
  const [date, setDate] = useState(lastGathering);
  const [here, setHere] = useState<Set<string>>(new Set());
  const [guests, setGuests] = useState(0);
  const [voice, setVoice] = useState(false);
  const [loadedFor, setLoadedFor] = useState("");

  const roster = useMemo(() => (students.data ?? []).filter((s) => s.leaderMemberId === leaderId), [students.data, leaderId]);
  const nights = useMemo(() => (history.data ?? []).filter((n) => n.leaderMemberId === leaderId), [history.data, leaderId]);
  const missing = missingStreak(roster, nights);

  // Load what was already saved for that night, if anything.
  useEffect(() => {
    if (!history.data || loadedFor === date) return;
    const saved = nights.find((n) => n.date === date);
    setHere(new Set(saved?.present ?? []));
    setGuests(saved?.guests ?? 0);
    setLoadedFor(date);
  }, [history.data, nights, date, loadedFor]);

  const save = useAction(
    () => api.saveAttendance({ leaderMemberId: leaderId, date, present: [...here], guests }),
    [attKeys.all],
  );
  const savedNight = nights.find((n) => n.date === date);
  const unchanged = savedNight && savedNight.guests === guests && savedNight.present.length === here.size && savedNight.present.every((id) => here.has(id));

  if (students.isLoading || history.isLoading) return <Loading />;
  const toggle = (id: string) => {
    const n = new Set(here);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setHere(n);
  };

  return (
    <>
      <h1>Attendance</h1>
      <p className="sub">{title || "Your group"} · {dayLabel(date)}</p>
      <div className="field">
        <label htmlFor="att-date">Night</label>
        <input id="att-date" type="date" value={date} max={localDate()} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </div>
      <div className="row" style={{ marginBottom: 10 }}>
        <button className="mic" onClick={() => setVoice(true)} aria-label="Take attendance by voice"><Icon name="mic" /></button>
        <div className="grow"><div className="ttl">Say who was here</div><div className="meta">"Jake, Noah and two new guests…"</div></div>
      </div>
      {missing.map(({ student, missed }) => (
        <div key={student.id} className="card" style={{ borderColor: "var(--yel)", background: "var(--yelSoft)", fontSize: 15 }}>
          <b>{student.name}</b> has missed {missed} weeks in a row. Reach out this week?
        </div>
      ))}
      <div className="list">
        {roster.length ? roster.map((s) => {
          const on = here.has(s.id);
          return (
            <button key={s.id} className="li" onClick={() => toggle(s.id)} aria-pressed={on}>
              <span className={`check ${on ? "on" : ""}`}>{on && <Icon name="check" />}</span>
              <div className="grow ttl">{s.name}</div>
              {s.grade && <span className="meta">{s.grade}th</span>}
            </button>
          );
        }) : <div className="li meta">No students on this roster yet. Ask your coordinator to add them.</div>}
        <div className="li">
          <div className="grow"><div className="ttl">First-time guests</div><div className="meta">Just a count for now</div></div>
          <button className="btn line sm" onClick={() => setGuests(Math.max(0, guests - 1))} aria-label="One fewer guest">−</button>
          <b style={{ width: 24, textAlign: "center" }} aria-live="polite">{guests}</b>
          <button className="btn line sm" onClick={() => setGuests(guests + 1)} aria-label="One more guest">+</button>
        </div>
      </div>
      <ErrorNote error={save.error} />
      <button className="btn full" disabled={save.isPending || (!!unchanged)} onClick={() =>
        save.mutate(undefined, { onSuccess: () => { toast(`Saved · ${here.size + guests} here`); onSaved?.(); } })}>
        {save.isPending ? "Saving…" : unchanged ? `✓ Saved · ${here.size + guests} here` : `Save · ${here.size + guests} here`}
      </button>
      {voice && (
        <VoiceSheet
          kind="attendance" title="Take attendance by voice" hint="Say who was here, and how many new guests."
          context={{ roster: roster.map((s) => s.name) }} onClose={() => setVoice(false)}
          review={({ said, ai, aiNote }) => {
            const heard = matchRoster(ai, said, roster.map((s) => s.name));
            const ids = roster.filter((s) => heard.names.includes(s.name)).map((s) => s.id);
            return (
              <>
                <div className="ai"><b>{ai ? "AI HEARD" : "HEARD"}</b>
                  <p style={{ margin: "6px 0 0" }}>{heard.names.length ? heard.names.join(", ") : "No names from the roster"}{heard.guests ? ` + ${heard.guests} new guest${heard.guests > 1 ? "s" : ""}` : ""}</p>
                </div>
                <SaidFooter said={said} aiNote={aiNote} />
                <button className="btn full" style={{ marginTop: 12 }} onClick={() => {
                  setHere(new Set(ids));
                  setGuests(heard.guests);
                  setVoice(false);
                  toast("Checked off. Look it over, then Save.");
                }}>Check them off</button>
              </>
            );
          }}
        />
      )}
    </>
  );
}

/** Use the AI's list if it came back; otherwise match first names in what was said. */
export function matchRoster(ai: Record<string, unknown> | null, said: string, roster: string[]): { names: string[]; guests: number } {
  if (ai && Array.isArray(ai.names)) {
    const g = Number(ai.guests);
    return { names: (ai.names as unknown[]).filter((n): n is string => typeof n === "string" && roster.includes(n)), guests: Number.isFinite(g) ? Math.max(0, Math.min(50, Math.round(g))) : 0 };
  }
  const low = said.toLowerCase();
  const words: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const m = low.match(/(\d+|a|one|two|three|four|five|six|seven|eight|nine|ten)\s+(new\s+|first[- ]time\s+)?(guest|visitor|kid|friend)/);
  return {
    names: roster.filter((n) => new RegExp(`\\b${firstName(n).toLowerCase().replace(/[^a-z]/g, "")}\\b`).test(low)),
    guests: m ? (Number(m[1]) || words[m[1]] || 0) : 0,
  };
}

/* ---------------- Staff and coordinators: trends ---------------- */

function AttendanceDashboard() {
  const { member } = useMe();
  const students = useStudents();
  const members = useMembers();
  const history = useAttendanceSince(since());
  const [taking, setTaking] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);
  if (students.isLoading || history.isLoading || members.isLoading) return <Loading />;
  if (taking) return <><button className="back" onClick={() => setTaking(null)}><Icon name="left" size={20} /> Back</button><TakeAttendance leaderId={taking.id} title={`${taking.name}'s group`} onSaved={() => setTaking(null)} /></>;

  const leaders = (members.data ?? []).filter((m) => m.role === "leader" && (member.role !== "coordinator" || m.groupId === member.groupId));
  const leaderIds = new Set(leaders.map((l) => l.id));
  const nights = (history.data ?? []).filter((n) => leaderIds.has(n.leaderMemberId));
  const totals = weeklyTotals(nights).slice(-12);
  const last = totals[totals.length - 1];
  const prev = totals[totals.length - 2];
  const max = Math.max(1, ...totals.map((t) => t.total));
  const avg = totals.length ? Math.round(totals.reduce((a, t) => a + t.total, 0) / totals.length) : 0;
  const roster = (students.data ?? []).filter((s) => s.leaderMemberId && leaderIds.has(s.leaderMemberId));
  const missing = missingStreak(roster, nights);
  const name = (id: string | null) => leaders.find((l) => l.id === id);
  const lastNights = last ? nights.filter((n) => n.date === last.date) : [];
  const change = last && prev ? last.total - prev.total : null;

  return (
    <>
      <h1>Attendance</h1>
      <p className="sub">{member.role === "coordinator" ? "Your leaders' groups" : "All small groups"} · last 12 weeks</p>
      <div className="tiles">
        <div className="tile"><span>{last ? dayLabel(last.date) : "Last night"}</span><b>{last?.total ?? "–"}</b>
          {change !== null && <em style={{ color: change >= 0 ? "var(--grn)" : "var(--red)" }}>{change >= 0 ? "+" : ""}{change} from the week before</em>}</div>
        <div className="tile"><span>Weekly average</span><b>{avg || "–"}</b><em className="meta">{totals.length} nights</em></div>
        <div className="tile"><span>First-time guests</span><b>{totals.reduce((a, t) => a + t.guests, 0)}</b><em className="meta">last 12 weeks</em></div>
        <div className="tile"><span>Groups reported</span><b>{lastNights.length}/{leaders.length}</b><em className="meta">last night</em></div>
      </div>

      <h2>Weekly totals</h2>
      <div className="card">
        {totals.length ? (
          <>
            <div className="bars" style={{ height: 150 }} role="img" aria-label={`Weekly attendance: ${totals.map((t) => `${dayLabel(t.date)} ${t.total}`).join(", ")}`}>
              {totals.map((t, i) => <div key={t.date} className={i === totals.length - 1 ? "now" : ""} style={{ height: `${Math.round((t.total / max) * 100)}%` }}><span>{t.total}</span></div>)}
            </div>
            <div className="axis">{totals.map((t, i) => <span key={t.date}>{i % 3 === 0 ? `${Number(t.date.slice(5, 7))}/${Number(t.date.slice(8))}` : ""}</span>)}</div>
          </>
        ) : <p className="empty">No attendance yet. Leaders take it from their phone after group.</p>}
      </div>

      {lastNights.length > 0 && (
        <>
          <h2>By group, {last && dayLabel(last.date)}</h2>
          <div className="card">
            {leaders.map((l) => {
              const n = lastNights.find((x) => x.leaderMemberId === l.id);
              const size = roster.filter((s) => s.leaderMemberId === l.id).length;
              const v = n ? n.present.length + n.guests : 0;
              return (
                <div key={l.id} className="row" style={{ fontSize: 15, marginBottom: 8 }}>
                  <div style={{ width: "8.5em" }}>{l.title || firstName(l.name)}</div>
                  <div className="grow"><div className="meter" style={{ margin: 0 }}><i style={{ width: `${size ? Math.min(100, (v / size) * 100) : 0}%` }} /></div></div>
                  <div style={{ width: "4.5em", textAlign: "right" }}>{n ? `${v}/${size}` : "not in"}</div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <h2>Missing 3+ weeks</h2>
      <div className="list">
        {missing.length ? missing.map(({ student, missed }) => (
          <div key={student.id} className="li">
            <div className="grow"><div className="ttl">{student.name}</div><div className="meta">{name(student.leaderMemberId)?.title || ""}{name(student.leaderMemberId) ? ` · ${name(student.leaderMemberId)!.name}` : ""}</div></div>
            <span className="badge b-y">{missed} weeks</span>
          </div>
        )) : <div className="li meta">Nobody has missed 3 weeks in a row.</div>}
      </div>

      <h2>Take attendance for a group</h2>
      <div className="list">
        {leaders.map((l) => (
          <button key={l.id} className="li" onClick={() => setTaking(l)}>
            <div className="grow"><div className="ttl">{l.title || l.name}</div><div className="meta">{l.name} · {roster.filter((s) => s.leaderMemberId === l.id).length} students</div></div>
            <span className="chev"><Icon name="chev" size={18} /></span>
          </button>
        ))}
      </div>
      <button className="btn ghost full" onClick={() => setAdding(true)}><Icon name="plus" size={18} style={{ verticalAlign: -3 }} /> Add a student to a roster</button>
      {adding && <AddStudent leaders={leaders} onClose={() => setAdding(false)} />}
    </>
  );
}

function AddStudent({ leaders, onClose }: { leaders: Member[]; onClose: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: "", grade: "", leaderMemberId: leaders[0]?.id ?? "" });
  const add = useAction(() => api.addStudent({ name: f.name.trim(), grade: f.grade.trim(), leaderMemberId: f.leaderMemberId || null }), [attKeys.students]);
  return (
    <Sheet title="Add a student" onClose={onClose}>
      <p className="sub">Students are names on a roster only. They never sign in.</p>
      <form onSubmit={(e) => { e.preventDefault(); add.mutate(undefined, { onSuccess: () => { toast(`${f.name.trim()} added`); setF({ ...f, name: "" }); } }); }}>
        <div className="field"><label htmlFor="st-name">Name</label><input id="st-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Jake Morris" /></div>
        <div className="field"><label htmlFor="st-grade">Grade</label><input id="st-grade" inputMode="numeric" value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value.replace(/\D/g, "").slice(0, 2) })} placeholder="9" /></div>
        <div className="field"><label htmlFor="st-leader">Small group</label>
          <select id="st-leader" value={f.leaderMemberId} onChange={(e) => setF({ ...f, leaderMemberId: e.target.value })}>
            {leaders.map((l) => <option key={l.id} value={l.id}>{l.title ? `${l.title} (${l.name})` : l.name}</option>)}
          </select></div>
        <ErrorNote error={add.error} />
        <button className="btn full" disabled={!f.name.trim() || add.isPending}>{add.isPending ? "Adding…" : "Add student"}</button>
      </form>
    </Sheet>
  );
}
