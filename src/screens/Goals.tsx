// Team goals. The main admin sets them (by hand, from ready-made ideas, or with the AI
// helper); staff and coordinators log progress as it happens; everyone sees how it's going.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useMe, useWords } from "../auth/AuthProvider";
import { api, type Goal, type GoalIdea } from "../data";
import { planKeys, useAction, useGoals } from "../data/hooks";
import { isOversight, relTime } from "../lib/format";
import { cleanIdeas, goalIdeas, ideasFor } from "../lib/goalIdeas";
import { ErrorNote, Loading, MicButton } from "../components/bits";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { Field, SayItSheet } from "../voice/flows";

const num = (s: string) => Number(s.replace(/[^\d.]/g, ""));
const shortDay = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function GoalRow({ g, onLog, onEdit }: { g: Goal; onLog?: () => void; onEdit?: () => void }) {
  const pct = Math.min(100, Math.round((g.current / g.target) * 100));
  return (
    <div>
      <div className="row"><div className="grow ttl" style={{ fontSize: 15 }}>{g.title}</div><b>{pct}%</b></div>
      <div className="meter"><i style={{ width: `${pct}%`, background: pct >= 100 ? "var(--grn)" : undefined }} /></div>
      <div className="meta">{g.current.toLocaleString()} of {g.target.toLocaleString()} {g.unit}{pct >= 100 ? " · reached! 🎉" : ""}{g.due ? ` · by ${shortDay(g.due)}` : ""}</div>
      {(onLog || onEdit) && g.why && <div className="meta" style={{ marginTop: 2 }}>{g.why}</div>}
      {(onLog || onEdit) && (
        <div className="row" style={{ marginTop: 8, gap: 8 }}>
          {onLog && <button className="btn line sm" onClick={onLog}><Icon name="plus" size={16} style={{ verticalAlign: -3 }} /> Log progress</button>}
          {onEdit && <button className="btn ghost sm" onClick={onEdit}>Edit</button>}
        </div>
      )}
    </div>
  );
}

export function Goals() {
  const { member } = useMe();
  const goals = useGoals();
  const admin = member.role === "admin";
  const canLog = isOversight(member.role);
  const [edit, setEdit] = useState<Goal | "new" | null>(null);
  const [log, setLog] = useState<Goal | null>(null);
  const [coach, setCoach] = useState(false);

  const list = goals.data ?? [];
  const groups = new Map<string, Goal[]>();
  for (const g of list) groups.set(g.category || "Other goals", [...(groups.get(g.category || "Other goals") ?? []), g]);

  return (
    <>
      <h1>Goals</h1>
      <p className="sub">What the team is working toward this year.</p>
      {admin && (
        <button className="card" style={{ display: "flex", gap: 12, alignItems: "center", width: "100%", textAlign: "left", cursor: "pointer" }} onClick={() => setCoach(true)}>
          <span style={{ fontSize: 28 }} aria-hidden>✨</span>
          <span className="grow"><b>Set goals with AI</b><br /><span className="meta">Say what you hope to see this year. AI suggests goals with targets, and you pick the ones to keep.</span></span>
        </button>
      )}
      {goals.isLoading ? <Loading /> : list.length ? [...groups].map(([cat, gs]) => (
        <section key={cat}>
          <h2>{cat}</h2>
          <div className="card" style={{ display: "grid", gap: 18 }}>
            {gs.map((g) => <GoalRow key={g.id} g={g} onLog={canLog ? () => setLog(g) : undefined} onEdit={admin ? () => setEdit(g) : undefined} />)}
          </div>
        </section>
      )) : <p className="sub">No goals yet.{admin ? " Tap “Set goals with AI” or add one yourself." : " Your admin sets the team's goals."}</p>}
      <ErrorNote error={goals.error} />
      {admin && <button className="btn ghost full" onClick={() => setEdit("new")}><Icon name="plus" size={18} style={{ verticalAlign: -3 }} /> Add a goal myself</button>}
      {edit && <GoalSheet goal={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}
      {log && <LogSheet goal={log} onClose={() => setLog(null)} />}
      {coach && <GoalCoach existing={list} onClose={() => setCoach(false)} />}
    </>
  );
}

/* ---------------- Log progress ("2 baptisms Sunday") ---------------- */

function LogSheet({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState("1");
  const [note, setNote] = useState("");
  const [voice, setVoice] = useState(false);
  const history = useQuery({ queryKey: ["goal-updates", goal.id], queryFn: () => api.goalUpdates(goal.id) });
  const n = num(amount);
  const save = useAction(() => api.logGoal(goal.id, n, note.trim()), [planKeys.goals, ["goal-updates", goal.id]]);
  const fix = useAction(() => api.logGoal(goal.id, -n, note.trim() || "Correction"), [planKeys.goals, ["goal-updates", goal.id]]);
  const bump = (d: number) => setAmount(String(Math.max(1, (n || 0) + d)));
  return (
    <Sheet title={goal.title} onClose={onClose}>
      <p className="sub" style={{ marginTop: 0 }}>Now at {goal.current.toLocaleString()} of {goal.target.toLocaleString()} {goal.unit}.</p>
      <div className="field"><label htmlFor="gl-amt">How many to add</label>
        <div className="row">
          <button className="btn line" type="button" aria-label="One less" onClick={() => bump(-1)}>−</button>
          <input id="gl-amt" inputMode="decimal" className="grow" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ textAlign: "center" }} />
          <button className="btn line" type="button" aria-label="One more" onClick={() => bump(1)}>+</button>
        </div></div>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div className="grow"><Field id="gl-note" label="Note (optional)" value={note} onChange={setNote} /></div>
        <MicButton small label="Say the note" onClick={() => setVoice(true)} />
      </div>
      <ErrorNote error={save.error ?? fix.error} />
      <button className="btn full" disabled={save.isPending || !(n > 0)}
        onClick={() => save.mutate(undefined, { onSuccess: () => { toast(`Added ${n} to ${goal.title}`); onClose(); } })}>{save.isPending ? "Saving…" : `Add ${n > 0 ? n : ""}`}</button>
      <button className="btn ghost full" style={{ marginTop: 8 }} disabled={fix.isPending || !(n > 0) || goal.current <= 0}
        onClick={() => fix.mutate(undefined, { onSuccess: () => { toast("Taken off"); onClose(); } })}>Take {n > 0 ? n : ""} off (a mistake)</button>
      <h2>Recent</h2>
      {history.isLoading ? <Loading /> : (history.data ?? []).length ? (
        <div className="card" style={{ display: "grid", gap: 10 }}>
          {history.data!.map((u) => (
            <div key={u.id}><b>{u.amount > 0 ? `+${u.amount}` : u.amount}</b> {u.note && <span>· {u.note}</span>}
              <div className="meta">{u.by ? `${u.by} · ` : ""}{relTime(u.at)}</div></div>
          ))}
        </div>
      ) : <p className="sub">Nothing logged yet.</p>}
      {voice && <SayItSheet title="Say the note" hint="For example: “Two students baptized at youth tonight.”" onUse={(t) => {
        setNote(t);
        const m = t.match(/\b(\d+)\b/); if (m) setAmount(m[1]);
      }} onClose={() => setVoice(false)} />}
    </Sheet>
  );
}

/* ---------------- Add or edit one goal ---------------- */

function GoalSheet({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const toast = useToast();
  const { church } = useMe();
  const [f, setF] = useState({
    title: goal?.title ?? "", current: String(goal?.current ?? 0), target: String(goal?.target ?? ""), unit: goal?.unit ?? "",
    category: goal?.category ?? "", why: goal?.why ?? "", due: goal?.due ?? "",
  });
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const save = useAction(() => api.saveGoal({
    title: f.title.trim(), current: num(f.current) || 0, target: num(f.target), unit: f.unit.trim(),
    category: f.category.trim(), why: f.why.trim(), due: f.due || null,
  }, goal?.id), [planKeys.goals]);
  const del = useAction(() => api.deleteGoal(goal!.id), [planKeys.goals]);
  const pick = (i: GoalIdea) => setF({ ...f, title: i.title, target: String(i.target), unit: i.unit, category: i.category, why: i.why });
  return (
    <Sheet title={goal ? "Edit goal" : "New goal"} onClose={onClose}>
      {!goal && (
        <div className="field"><label>Start from an idea</label>
          <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
            {goalIdeas(church.type).map((i) => <button type="button" key={i.title} className="chip" aria-pressed={f.title === i.title} onClick={() => pick(i)}>{i.title}</button>)}
          </div></div>
      )}
      <Field id="gl-title" label="Goal" value={f.title} onChange={set("title")} />
      <div className="row">
        <div className="field grow"><label htmlFor="gl-cur">Where we are now</label><input id="gl-cur" inputMode="decimal" value={f.current} onChange={(e) => set("current")(e.target.value)} /></div>
        <div className="field grow"><label htmlFor="gl-target">Target</label><input id="gl-target" inputMode="decimal" value={f.target} onChange={(e) => set("target")(e.target.value)} /></div>
      </div>
      <div className="row">
        <div className="field grow"><label htmlFor="gl-unit">Counting</label><input id="gl-unit" value={f.unit} placeholder="people" onChange={(e) => set("unit")(e.target.value)} /></div>
        <div className="field grow"><label htmlFor="gl-cat">Group it under</label><input id="gl-cat" value={f.category} placeholder="Faith steps" onChange={(e) => set("category")(e.target.value)} /></div>
      </div>
      <Field id="gl-why" label="Why it matters (optional)" value={f.why} onChange={set("why")} />
      <div className="field"><label htmlFor="gl-due">Finish by (optional)</label><input id="gl-due" type="date" value={f.due} onChange={(e) => set("due")(e.target.value)} /></div>
      <ErrorNote error={save.error ?? del.error} />
      <button className="btn full" disabled={save.isPending || !f.title.trim() || !(num(f.target) > 0)}
        onClick={() => save.mutate(undefined, { onSuccess: () => { toast("Goal saved"); onClose(); } })}>{save.isPending ? "Saving…" : "Save"}</button>
      {goal && <button className="btn ghost full" style={{ marginTop: 8 }} disabled={del.isPending}
        onClick={() => del.mutate(undefined, { onSuccess: () => { toast("Goal removed"); onClose(); } })}>Remove goal</button>}
    </Sheet>
  );
}

/* ---------------- The AI goal helper (main admin only) ---------------- */

interface Pick extends GoalIdea { keep: boolean }

function GoalCoach({ existing, onClose }: { existing: Goal[]; onClose: () => void }) {
  const toast = useToast();
  const { church } = useMe();
  const w = useWords();
  const [said, setSaid] = useState("");
  const [numbers, setNumbers] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [voice, setVoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [ideas, setIdeas] = useState<Pick[] | null>(null);
  const due = `${new Date().getFullYear() + (new Date().getMonth() === 11 ? 1 : 0)}-12-31`;

  async function suggest() {
    setBusy(true);
    setNote("");
    const titles = existing.map((g) => g.title);
    const text = [said.trim(), picked.length ? `I want goals for: ${picked.join(", ")}.` : ""].filter(Boolean).join("\n");
    let out: GoalIdea[] = [];
    try {
      out = cleanIdeas(await api.summarize("goals", text, { team: w.typeLabel.toLowerCase(), existing: titles, numbers: numbers.trim() }));
    } catch { /* fall back below */ }
    if (!out.length) {
      out = ideasFor(church.type, said, picked, titles);
      setNote(out.length ? "AI isn't connected yet, so these come from common goals that match what you said. Change any number." : "Pick a few ideas above, or say a bit more about what you hope to see.");
    }
    setIdeas(out.map((g) => ({ ...g, keep: true })));
    setBusy(false);
  }

  const keep = (ideas ?? []).filter((i) => i.keep && i.title.trim() && i.target > 0);
  const add = useAction(async () => {
    for (const i of keep) await api.saveGoal({ title: i.title.trim(), current: 0, target: i.target, unit: i.unit, category: i.category, why: i.why, due });
  }, [planKeys.goals]);
  const change = (n: number, patch: Partial<Pick>) => setIdeas((l) => l!.map((x, j) => (j === n ? { ...x, ...patch } : x)));

  return (
    <Sheet title="Set goals with AI" onClose={onClose}>
      {!ideas ? (
        <>
          <p className="sub" style={{ marginTop: 0 }}>Tell me what a great year looks like for {church.name}. Talk or type.</p>
          <div className="row" style={{ alignItems: "flex-end" }}>
            <div className="grow"><Field id="coach-said" label="What do you hope to see this year?" value={said} onChange={setSaid} multiline /></div>
            <MicButton small label="Say it" onClick={() => setVoice(true)} />
          </div>
          <div className="field"><label>Or tap a few ideas</label>
            <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
              {goalIdeas(church.type).map((i) => (
                <button type="button" key={i.title} className="chip" aria-pressed={picked.includes(i.title)}
                  onClick={() => setPicked((p) => (p.includes(i.title) ? p.filter((x) => x !== i.title) : [...p, i.title]))}>{i.title}</button>
              ))}
            </div></div>
          <Field id="coach-nums" label="Your numbers today (optional)" value={numbers} onChange={setNumbers} />
          <p className="meta" style={{ marginTop: -6 }}>For example: “about 80 each week, 12 leaders, 6 baptisms last year.” It helps AI pick fair targets.</p>
          <button className="btn full" disabled={busy || (!said.trim() && !picked.length)} onClick={suggest}>{busy ? "Thinking…" : "✨ Suggest goals"}</button>
        </>
      ) : (
        <>
          <p className="sub" style={{ marginTop: 0 }}>{note || "Here's what AI suggests. Change any name or number, and untick what you don't want."}</p>
          <div style={{ display: "grid", gap: 10 }}>
            {ideas.map((i, n) => (
              <div key={n} className="card" style={{ margin: 0, opacity: i.keep ? 1 : 0.55 }}>
                <label className="row" style={{ gap: 10, alignItems: "center" }}>
                  <input type="checkbox" checked={i.keep} onChange={(e) => change(n, { keep: e.target.checked })} aria-label={`Keep ${i.title}`} />
                  <input className="grow" value={i.title} aria-label="Goal name" onChange={(e) => change(n, { title: e.target.value })} style={{ fontWeight: 700 }} />
                </label>
                <div className="row" style={{ marginTop: 8, gap: 8, alignItems: "center" }}>
                  <span className="meta">Target</span>
                  <input inputMode="numeric" value={String(i.target || "")} aria-label={`Target for ${i.title}`} style={{ width: 90 }}
                    onChange={(e) => change(n, { target: num(e.target.value) })} />
                  <span className="meta grow">{i.unit}{i.category ? ` · ${i.category}` : ""}</span>
                </div>
                {i.why && <div className="meta" style={{ marginTop: 6 }}>{i.why}</div>}
              </div>
            ))}
          </div>
          <ErrorNote error={add.error} />
          <button className="btn full" style={{ marginTop: 12 }} disabled={add.isPending || !keep.length}
            onClick={() => add.mutate(undefined, { onSuccess: () => { toast(`Added ${keep.length} goal${keep.length === 1 ? "" : "s"}`); onClose(); } })}>
            {add.isPending ? "Adding…" : `Add ${keep.length} goal${keep.length === 1 ? "" : "s"}`}</button>
          <button className="btn ghost full" style={{ marginTop: 8 }} onClick={() => setIdeas(null)}>Start over</button>
        </>
      )}
      {voice && <SayItSheet title="What do you hope to see?" hint="For example: “I want to see 30 students baptized and more guests coming back.”"
        onUse={(t) => setSaid((s) => (s ? `${s} ${t}` : t))} onClose={() => setVoice(false)} />}
    </Sheet>
  );
}
