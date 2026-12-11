// Tasks, the yearly calendar, and ministry goals.
import { useMemo, useState } from "react";
import { useMe } from "../auth/AuthProvider";
import { api, type CalEvent, type EventInput, type Goal, type Task } from "../data";
import { planKeys, useAction, useEvents, useGoals, useMemberLookup, useMembers, useTasks } from "../data/hooks";
import { dayLabel, firstName, isOversight, isStaff, localDate } from "../lib/format";
import { Avatar, ErrorNote, Loading, MicButton } from "../components/bits";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { SaidFooter, VoiceSheet, type ReviewProps } from "../voice/VoiceSheet";
import { Field, SayItSheet } from "../voice/flows";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDay = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });

/* ================= Tasks ================= */

export function dueLabel(d: string | null): { text: string; late: boolean } {
  if (!d) return { text: "No due date", late: false };
  const today = localDate();
  if (d < today) return { text: `Was due ${shortDay(d)}`, late: true };
  if (d === today) return { text: "Due today", late: false };
  return { text: `Due ${dayLabel(d)}`, late: false };
}

export function TaskRow({ t, showWho }: { t: Task; showWho: boolean }) {
  const who = useMemberLookup();
  const { member } = useMe();
  const toast = useToast();
  const toggle = useAction((done: boolean) => api.setTaskDone(t.id, done), [planKeys.tasks]);
  const due = dueLabel(t.dueDate);
  const can = isOversight(member.role) || t.assigneeMemberId === member.id;
  return (
    <div className="li">
      <button className={`check ${t.done ? "on" : ""}`} disabled={!can || toggle.isPending} aria-pressed={t.done}
        aria-label={t.done ? `Mark "${t.title}" not done` : `Mark "${t.title}" done`}
        onClick={() => toggle.mutate(!t.done, { onSuccess: () => toast(t.done ? "Moved back to open" : "Nice! Task done") })}>
        {t.done && <Icon name="check" />}
      </button>
      <div className="grow">
        <div className="ttl" style={t.done ? { textDecoration: "line-through", color: "var(--mute)" } : undefined}>{t.title}</div>
        <div className="meta">
          {showWho && <>{who(t.assigneeMemberId)?.name ?? "Anyone"} · </>}
          <span style={due.late && !t.done ? { color: "var(--red)", fontWeight: 600 } : undefined}>{due.text}</span>
        </div>
      </div>
    </div>
  );
}

export function Tasks() {
  const { member } = useMe();
  const tasks = useTasks();
  const oversight = isOversight(member.role);
  const [filter, setFilter] = useState<"mine" | "open" | "done">(oversight ? "open" : "mine");
  const [adding, setAdding] = useState<"voice" | "type" | null>(null);
  const list = useMemo(() => {
    const all = tasks.data ?? [];
    const f = filter === "done" ? all.filter((t) => t.done)
      : filter === "mine" ? all.filter((t) => !t.done && t.assigneeMemberId === member.id)
      : all.filter((t) => !t.done);
    return [...f].sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
  }, [tasks.data, filter, member.id]);

  return (
    <>
      <h1>Tasks</h1>
      <p className="sub">{oversight ? "Assign tasks to your team and see what's done." : "What's on your plate. Check things off when they're done."}</p>
      <div className="seg">
        {(oversight ? [["open", "All open"], ["mine", "Mine"], ["done", "Done"]] : [["mine", "To do"], ["done", "Done"]]).map(([k, l]) => (
          <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k as typeof filter)}>{l}</button>
        ))}
      </div>
      {tasks.isLoading ? <Loading /> : (
        <div className="list">
          {list.map((t) => <TaskRow key={t.id} t={t} showWho={filter !== "mine"} />)}
          {!list.length && <div className="li meta">{filter === "done" ? "Nothing checked off yet." : "All caught up!"}</div>}
        </div>
      )}
      <ErrorNote error={tasks.error} />
      {oversight && (
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn grow" onClick={() => setAdding("voice")}><Icon name="mic" size={18} style={{ verticalAlign: -3 }} /> Add a task by voice</button>
          <button className="btn line" onClick={() => setAdding("type")}>Type it</button>
        </div>
      )}
      {adding && <AddTaskSheet startTyping={adding === "type"} onClose={() => setAdding(null)} />}
    </>
  );
}

function AddTaskSheet({ startTyping, onClose }: { startTyping: boolean; onClose: () => void }) {
  const members = useMembers();
  const people = (members.data ?? []).map((m) => m.name);
  return (
    <VoiceSheet kind="task" title="New task" hint="Say the task, who it's for, and when. Like: “Remind Hannah to send the retreat forms by Friday.”"
      startTyping={startTyping} context={{ people }} onClose={onClose}
      review={(r) => <TaskReview {...r} onDone={onClose} />} />
  );
}

function TaskReview({ said, ai, aiNote, onDone }: ReviewProps & { onDone: () => void }) {
  const { member } = useMe();
  const members = useMembers();
  const toast = useToast();
  const team = (members.data ?? []).filter((m) => member.role !== "coordinator" || m.id === member.id || (m.role === "leader" && m.groupId === member.groupId));
  const guessWho = () => {
    const name = String(ai?.who ?? "").toLowerCase();
    const hit = team.find((m) => name && (m.name.toLowerCase() === name || firstName(m.name).toLowerCase() === name.split(" ")[0]))
      ?? team.find((m) => said.toLowerCase().includes(firstName(m.name).toLowerCase()) && m.id !== member.id);
    return hit?.id ?? "";
  };
  const due = typeof ai?.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ai.due) ? ai.due : "";
  const [t, setT] = useState({ title: String(ai?.title ?? "") || said, who: guessWho(), due });
  const save = useAction(() => api.saveTask({ title: t.title.trim(), assigneeMemberId: t.who || null, dueDate: t.due || null }), [planKeys.tasks]);
  return (
    <>
      <Field id="tk-title" label="Task" value={t.title} onChange={(v) => setT({ ...t, title: v })} />
      <div className="field"><label htmlFor="tk-who">Who</label>
        <select id="tk-who" value={t.who} onChange={(e) => setT({ ...t, who: e.target.value })}>
          <option value="">Pick someone</option>
          {team.map((m) => <option key={m.id} value={m.id}>{m.id === member.id ? `Me (${m.name})` : m.name}</option>)}
        </select></div>
      <div className="field"><label htmlFor="tk-due">Due</label>
        <input id="tk-due" type="date" value={t.due} onChange={(e) => setT({ ...t, due: e.target.value })} /></div>
      <SaidFooter said={said} aiNote={aiNote} />
      <ErrorNote error={save.error} />
      <button className="btn full" style={{ marginTop: 12 }} disabled={save.isPending || !t.title.trim() || !t.who}
        onClick={() => save.mutate(undefined, { onSuccess: () => { toast("Task added"); onDone(); } })}>
        {save.isPending ? "Saving…" : "Add task"}
      </button>
    </>
  );
}

/* ================= Calendar ================= */

/** The next 12 months, starting this month. */
function monthsAhead(): { y: number; m: number }[] {
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
}
const inMonth = (e: CalEvent, y: number, m: number) => {
  const key = `${y}-${String(m + 1).padStart(2, "0")}`;
  const end = e.endsOn ?? e.startsOn;
  return e.startsOn.slice(0, 7) <= key && end.slice(0, 7) >= key;
};

export function EventCard({ e }: { e: CalEvent }) {
  const { member } = useMe();
  const who = useMemberLookup();
  const oversight = isOversight(member.role);
  const [editing, setEditing] = useState(false);
  const rsvp = useAction((g: boolean | null) => api.rsvp(e.id, g), [planKeys.events]);
  const d = new Date(e.startsOn + "T12:00:00");
  const mine = e.going.includes(member.id) ? true : e.notGoing.includes(member.id) ? false : null;
  const when = [d.toLocaleDateString("en-US", { weekday: "short" }), e.endsOn ? `${shortDay(e.startsOn)}–${shortDay(e.endsOn)}` : "", e.timeLabel, e.place].filter(Boolean).join(" · ");
  const canRsvp = !!(e.timeLabel || e.place || e.serving);
  return (
    <div className="card">
      <div className="row">
        <div className="date"><small>{MONTHS[d.getMonth()]}</small><b>{d.getDate()}</b></div>
        <div className="grow">
          <div className="ttl">{e.title}</div>
          <div className="meta">{when}</div>
          {e.serving && <div className="meta">Serving: {e.serving}</div>}
          {e.notes && <div className="meta">{e.notes}</div>}
        </div>
        {oversight && <button className="btn line sm" onClick={() => setEditing(true)}>Edit</button>}
      </div>
      {canRsvp && (
        <div className="row" style={{ marginTop: 10, flexWrap: "wrap" }}>
          <button className={`btn sm ${mine === true ? "" : "line"}`} disabled={rsvp.isPending} onClick={() => rsvp.mutate(mine === true ? null : true)}>{mine === true ? "✓ " : ""}I'll be there</button>
          <button className={`btn sm ${mine === false ? "" : "line"}`} disabled={rsvp.isPending} onClick={() => rsvp.mutate(mine === false ? null : false)}>Can't make it</button>
          {e.going.length > 0 && (
            <div className="row grow" style={{ justifyContent: "flex-end", gap: 0 }} title={e.going.map((g) => who(g)?.name).join(", ")}>
              {e.going.slice(0, 4).map((g) => <span key={g} style={{ marginLeft: -8 }}><Avatar m={who(g)} size="sm" /></span>)}
              <span className="meta" style={{ marginLeft: 6, whiteSpace: "nowrap" }}>{e.going.length} going</span>
            </div>
          )}
        </div>
      )}
      {editing && <EventSheet event={e} onClose={() => setEditing(false)} />}
    </div>
  );
}

export function Calendar() {
  const { member } = useMe();
  const events = useEvents();
  const months = monthsAhead();
  const [sel, setSel] = useState(0);
  const [adding, setAdding] = useState(false);
  const { y, m } = months[sel];
  const list = (events.data ?? []).filter((e) => inMonth(e, y, m));
  return (
    <>
      <h1>Calendar</h1>
      <p className="sub">The next 12 months. Tap a month to see what's coming.</p>
      <div className="year">
        {months.map((mo, i) => {
          const n = (events.data ?? []).filter((e) => inMonth(e, mo.y, mo.m)).length;
          return (
            <button key={i} aria-pressed={sel === i} onClick={() => setSel(i)}>
              {MONTHS[mo.m]}{mo.m === 0 || i === 0 ? ` ’${String(mo.y).slice(2)}` : ""}<em>{n ? `${n} event${n > 1 ? "s" : ""}` : "–"}</em>
            </button>
          );
        })}
      </div>
      <h2>{new Date(y, m, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" })}</h2>
      {events.isLoading ? <Loading /> : list.length ? list.map((e) => <EventCard key={e.id} e={e} />) : <p className="sub">Nothing planned yet.</p>}
      <ErrorNote error={events.error} />
      {isOversight(member.role) && (
        <button className="btn ghost full" onClick={() => setAdding(true)}><Icon name="plus" size={18} style={{ verticalAlign: -3 }} /> Add event</button>
      )}
      {adding && <EventSheet startMonth={`${y}-${String(m + 1).padStart(2, "0")}`} onClose={() => setAdding(false)} />}
    </>
  );
}

function EventSheet({ event, startMonth, onClose }: { event?: CalEvent; startMonth?: string; onClose: () => void }) {
  const toast = useToast();
  const blank: EventInput = { title: "", startsOn: startMonth && startMonth > localDate().slice(0, 7) ? `${startMonth}-01` : localDate(), endsOn: null, timeLabel: "", place: "", serving: "", notes: "" };
  const [f, setF] = useState<EventInput>(event ? { title: event.title, startsOn: event.startsOn, endsOn: event.endsOn, timeLabel: event.timeLabel, place: event.place, serving: event.serving, notes: event.notes } : blank);
  const [voice, setVoice] = useState(false);
  const save = useAction(() => api.saveEvent({ ...f, title: f.title.trim(), endsOn: f.endsOn && f.endsOn > f.startsOn ? f.endsOn : null }, event?.id), [planKeys.events]);
  const del = useAction(() => api.deleteEvent(event!.id), [planKeys.events]);
  const set = (k: keyof EventInput) => (v: string) => setF({ ...f, [k]: v });
  return (
    <Sheet title={event ? "Edit event" : "New event"} onClose={onClose}>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div className="grow"><Field id="ev-title" label="What" value={f.title} onChange={set("title")} /></div>
        <div style={{ marginBottom: 14 }}><MicButton small label="Say the event name" onClick={() => setVoice(true)} /></div>
      </div>
      <div className="row">
        <div className="field grow"><label htmlFor="ev-start">Date</label><input id="ev-start" type="date" value={f.startsOn} onChange={(e) => setF({ ...f, startsOn: e.target.value })} /></div>
        <div className="field grow"><label htmlFor="ev-end">Ends (optional)</label><input id="ev-end" type="date" value={f.endsOn ?? ""} onChange={(e) => setF({ ...f, endsOn: e.target.value || null })} /></div>
      </div>
      <Field id="ev-time" label="Time" value={f.timeLabel} onChange={set("timeLabel")} />
      <Field id="ev-place" label="Where" value={f.place} onChange={set("place")} />
      <Field id="ev-serving" label="Who's serving" value={f.serving} onChange={set("serving")} />
      <Field id="ev-notes" label="Notes" value={f.notes} onChange={set("notes")} multiline />
      <ErrorNote error={save.error ?? del.error} />
      <button className="btn full" disabled={save.isPending || !f.title.trim() || !f.startsOn}
        onClick={() => save.mutate(undefined, { onSuccess: () => { toast(event ? "Event saved" : "Event added"); onClose(); } })}>
        {save.isPending ? "Saving…" : event ? "Save" : "Add to calendar"}
      </button>
      {event && <button className="btn ghost full" style={{ marginTop: 8 }} disabled={del.isPending}
        onClick={() => del.mutate(undefined, { onSuccess: () => { toast("Event removed"); onClose(); } })}>Remove event</button>}
      {voice && <SayItSheetLazy onUse={(t) => setF({ ...f, title: t })} onClose={() => setVoice(false)} />}
    </Sheet>
  );
}

function SayItSheetLazy({ onUse, onClose }: { onUse: (t: string) => void; onClose: () => void }) {
  return <SayItSheet title="Say the event" hint="Say the event's name." onUse={onUse} onClose={onClose} />;
}

/* ================= Goals ================= */

export function GoalRow({ g, onEdit }: { g: Goal; onEdit?: () => void }) {
  const pct = Math.min(100, Math.round((g.current / g.target) * 100));
  return (
    <div>
      <div className="row"><div className="grow ttl" style={{ fontSize: 15 }}>{g.title}</div><b>{pct}%</b>
        {onEdit && <button className="btn line sm" onClick={onEdit}>Update</button>}</div>
      <div className="meter"><i style={{ width: `${pct}%`, background: pct >= 100 ? "var(--grn)" : undefined }} /></div>
      <div className="meta">{g.current} of {g.target} {g.unit}{pct >= 100 ? " · reached! 🎉" : ""}</div>
    </div>
  );
}

export function Goals() {
  const { member } = useMe();
  const goals = useGoals();
  const staff = isStaff(member.role);
  const [edit, setEdit] = useState<Goal | "new" | null>(null);
  return (
    <>
      <h1>Goals</h1>
      <p className="sub">What the ministry is working toward this year.</p>
      {goals.isLoading ? <Loading /> : (goals.data ?? []).length ? (
        <div className="card" style={{ display: "grid", gap: 16 }}>
          {goals.data!.map((g) => <GoalRow key={g.id} g={g} onEdit={staff ? () => setEdit(g) : undefined} />)}
        </div>
      ) : <p className="sub">No goals yet.</p>}
      <ErrorNote error={goals.error} />
      {staff && <button className="btn ghost full" onClick={() => setEdit("new")}><Icon name="plus" size={18} style={{ verticalAlign: -3 }} /> Add a goal</button>}
      {edit && <GoalSheet goal={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function GoalSheet({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ title: goal?.title ?? "", current: String(goal?.current ?? 0), target: String(goal?.target ?? ""), unit: goal?.unit ?? "" });
  const num = (s: string) => Number(s.replace(/[^\d.]/g, ""));
  const save = useAction(() => api.saveGoal({ title: f.title.trim(), current: num(f.current) || 0, target: num(f.target), unit: f.unit.trim() }, goal?.id), [planKeys.goals]);
  const del = useAction(() => api.deleteGoal(goal!.id), [planKeys.goals]);
  const bump = (d: number) => setF({ ...f, current: String(Math.max(0, (num(f.current) || 0) + d)) });
  return (
    <Sheet title={goal ? "Update goal" : "New goal"} onClose={onClose}>
      <Field id="gl-title" label="Goal" value={f.title} onChange={(v) => setF({ ...f, title: v })} />
      <div className="field"><label htmlFor="gl-cur">Where we are now</label>
        <div className="row">
          <button className="btn line" type="button" aria-label="One less" onClick={() => bump(-1)}>−</button>
          <input id="gl-cur" inputMode="decimal" className="grow" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} style={{ textAlign: "center" }} />
          <button className="btn line" type="button" aria-label="One more" onClick={() => bump(1)}>+</button>
        </div></div>
      <div className="row">
        <div className="field grow"><label htmlFor="gl-target">Target</label><input id="gl-target" inputMode="decimal" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} /></div>
        <div className="field grow"><label htmlFor="gl-unit">Counting</label><input id="gl-unit" value={f.unit} placeholder="students" onChange={(e) => setF({ ...f, unit: e.target.value })} /></div>
      </div>
      <ErrorNote error={save.error ?? del.error} />
      <button className="btn full" disabled={save.isPending || !f.title.trim() || !(num(f.target) > 0)}
        onClick={() => save.mutate(undefined, { onSuccess: () => { toast("Goal saved"); onClose(); } })}>{save.isPending ? "Saving…" : "Save"}</button>
      {goal && <button className="btn ghost full" style={{ marginTop: 8 }} disabled={del.isPending}
        onClick={() => del.mutate(undefined, { onSuccess: () => { toast("Goal removed"); onClose(); } })}>Remove goal</button>}
    </Sheet>
  );
}
