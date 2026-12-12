import { useEffect, useState } from "react";
import { AskButton } from "./ThisWeek";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMe, useWords } from "../auth/AuthProvider";
import { api, type Pack, type PackInput } from "../data";
import { packKeys, useAction, useGroups, useMembers, usePackProgress, usePacks } from "../data/hooks";
import { addDays, dayLabel, isOversight, localDate, nextWeekday, whenLabel } from "../lib/format";
import { currentPack } from "../lib/week";
import { BackButton, ErrorNote, Loading } from "../components/bits";
import { Icon } from "../components/Icon";
import { useToast } from "../components/Toast";

/** Leaders: "This week". Staff and coordinators: the pack list. */
export function Week() {
  const { member } = useMe();
  return isOversight(member.role) ? <PackList /> : <LeaderWeek />;
}

function LeaderWeek() {
  const packs = usePacks();
  if (packs.isLoading) return <Loading />;
  const p = currentPack(packs.data ?? []);
  if (!p) return (
    <>
      <h1>This week</h1>
      <p className="empty">No pack yet. Your coordinator's guide for the next night will show up here before you lead.</p>
    </>
  );
  return <PackBody p={p} heading="This week" />;
}

function PackList() {
  const packs = usePacks();
  const groups = useGroups();
  const nav = useNavigate();
  if (packs.isLoading) return <Loading />;
  const now = new Date().toISOString();
  const list = packs.data ?? [];
  const cur = currentPack(list);
  const scheduled = list.filter((p) => p.sendAt > now).sort((a, b) => a.forDate.localeCompare(b.forDate));
  const past = list.filter((p) => p.sendAt <= now && p.id !== cur?.id);
  const aud = (p: Pack) => (p.audience.length ? p.audience.map((g) => groups.data?.find((x) => x.id === g)?.name ?? "").join(", ") : "All leaders");
  const row = (p: Pack, badge: React.ReactNode) => (
    <Link key={p.id} className="li" to={`/packs/${p.id}`}>
      <div className="date"><small>{new Date(p.forDate + "T12:00:00").toLocaleDateString("en-US", { month: "short" })}</small><b>{Number(p.forDate.slice(8))}</b></div>
      <div className="grow"><div className="ttl">{p.title}</div><div className="meta">{[p.series && `${p.series}${p.week ? `, week ${p.week}` : ""}`, aud(p)].filter(Boolean).join(" · ")}</div></div>
      {badge}
    </Link>
  );

  return (
    <>
      <h1>Weekly leader pack</h1>
      <p className="sub">The guide, video and content leaders get before they lead.</p>
      <button className="btn full" onClick={() => nav("/packs/new")}><Icon name="plus" size={18} style={{ verticalAlign: -3 }} /> Write next week's pack</button>
      {cur && <><h2>This week</h2><div className="list">{row(cur, <span className="badge b-g">Sent</span>)}</div></>}
      {scheduled.length > 0 && <><h2>Scheduled</h2><div className="list">{scheduled.map((p) => row(p, <span className="badge b-b">Sends {dayLabel(localDate(new Date(p.sendAt)))}</span>))}</div></>}
      {past.length > 0 && <><h2>Earlier</h2><div className="list">{past.slice(0, 12).map((p) => row(p, <span className="chev"><Icon name="chev" size={18} /></span>))}</div></>}
      {!list.length && <p className="empty">No packs yet. Write the first one above.</p>}
    </>
  );
}

export function PackView() {
  const { id = "" } = useParams();
  const packs = usePacks();
  if (packs.isLoading) return <Loading />;
  const p = packs.data?.find((x) => x.id === id);
  if (!p) return <><BackButton to="/week" /><p className="empty">This pack isn't available.</p></>;
  return <><BackButton /><PackBody p={p} /></>;
}

function PackBody({ p, heading }: { p: Pack; heading?: string }) {
  const { member } = useMe();
  const oversight = isOversight(member.role);
  const mark = useAction((step: "opened" | "watched" | "read") => api.markPack(p.id, step), [packKeys.packs]);
  const toast = useToast();

  // Opening the pack counts as "opened" for leaders.
  useEffect(() => {
    if (!oversight && !p.mine.opened) mark.mutate("opened");
  }, [p.id]);

  return (
    <>
      <h1>{heading ?? p.title}</h1>
      <p className="sub">{[p.series && `${p.series}${p.week ? `, week ${p.week}` : ""}`, `for ${dayLabel(p.forDate)}`].filter(Boolean).join(" · ")}</p>
      {oversight && <PackStatus p={p} />}

      {(p.videoTitle || p.videoUrl) && (
        <>
          <a className="video" href={p.videoUrl || undefined} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}
            onClick={() => !oversight && p.videoUrl && !p.mine.watched && mark.mutate("watched")}>
            <div className="play"><Icon name="play" size={28} /></div>
            <small>Training: {p.videoTitle || "Video"}</small>
          </a>
          {!oversight && (
            <button className={`btn ${p.mine.watched ? "line" : "ghost"} full`} disabled={p.mine.watched}
              onClick={() => mark.mutate("watched")}>{p.mine.watched ? "✓ Watched" : "Mark video as watched"}</button>
          )}
          {!oversight && p.mine.watched && <AskButton pack={p} />}
        </>
      )}

      <h2>Leader guide</h2>
      <div className="card">
        <div className="ttl" style={{ fontSize: 18 }}>{p.title}</div>
        {p.scripture && <div className="meta">{p.scripture}</div>}
        {p.opener && <><h2 style={{ marginTop: 14 }}>Open with</h2><p style={{ margin: 0 }}>{p.opener}</p></>}
        {p.questions.length > 0 && <><h2>Discussion</h2><ol style={{ margin: 0, paddingLeft: 20 }}>{p.questions.map((q, i) => <li key={i} style={{ marginBottom: 6 }}>{q}</li>)}</ol></>}
        {p.activity && <><h2>Activity</h2><p style={{ margin: 0 }}>{p.activity}</p></>}
        {p.closing && <><h2>Close</h2><p style={{ margin: 0 }}>{p.closing}</p></>}
      </div>

      {p.files.length > 0 && (
        <>
          <h2>Content</h2>
          <div className="list">
            {p.files.map((f, i) => (
              <a key={i} className="li" href={f.url} target="_blank" rel="noreferrer">
                <Icon name="book" size={22} /><div className="grow">{f.name}</div><span className="chev"><Icon name="chev" size={18} /></span>
              </a>
            ))}
          </div>
        </>
      )}

      {!oversight && (
        <button className={`btn ${p.mine.read ? "line" : ""} full`} disabled={p.mine.read}
          onClick={() => mark.mutate("read", { onSuccess: () => toast(`Ready for ${dayLabel(p.forDate).split(",")[0]}!`) })}>
          {p.mine.read ? `✓ Ready for ${dayLabel(p.forDate).split(",")[0]}` : "I've read the guide"}
        </button>
      )}
      <ErrorNote error={mark.error} />
    </>
  );
}

function PackStatus({ p }: { p: Pack }) {
  const members = useMembers();
  const groups = useGroups();
  const progress = usePackProgress(p.id);
  const sent = p.sendAt <= new Date().toISOString();
  const leaders = (members.data ?? []).filter((m) => m.role === "leader" && (!p.audience.length || (m.groupId && p.audience.includes(m.groupId))));
  const opened = leaders.filter((m) => progress.data?.some((x) => x.memberId === m.id && x.opened));
  const ready = leaders.filter((m) => progress.data?.some((x) => x.memberId === m.id && x.read));
  const notYet = leaders.filter((m) => !opened.includes(m));
  const aud = p.audience.length ? p.audience.map((g) => groups.data?.find((x) => x.id === g)?.name ?? "").join(", ") : "All leaders";
  return (
    <div className="card">
      <dl className="kv">
        <dt>Goes to</dt><dd>{aud} ({leaders.length})</dd>
        <dt>{sent ? "Sent" : "Sends"}</dt><dd>{whenLabel(p.sendAt)}</dd>
      </dl>
      {sent && (
        <>
          <div className="meter"><i style={{ width: `${leaders.length ? (opened.length / leaders.length) * 100 : 0}%` }} /></div>
          <div className="meta">{opened.length} of {leaders.length} opened · {ready.length} ready{notYet.length ? `. Not yet: ${notYet.map((m) => m.name).join(", ")}` : ""}</div>
        </>
      )}
      <div className="btns" style={{ marginTop: 10 }}>
        <Link className="btn ghost sm" to={`/packs/${p.id}/edit`} style={{ textDecoration: "none" }}>Edit</Link>
        <Link className="btn line sm" to={`/packs/new?from=${p.id}`} style={{ textDecoration: "none" }}>Copy for next week</Link>
      </div>
    </div>
  );
}

/* ---------------- Write or edit a pack ---------------- */

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  return `${localDate(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function PackEditor() {
  const words = useWords();
  const { id } = useParams();
  const [search] = useSearchParams();
  const from = search.get("from");
  const packs = usePacks();
  const groups = useGroups();
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState<PackInput | null>(null);
  const [files, setFiles] = useState<{ name: string; url: string }[]>([]);

  useEffect(() => {
    if (f || packs.isLoading) return;
    const found = packs.data?.find((x) => x.id === (id ?? from));
    const base: PackInput | undefined = found && (({ id: _id, mine: _mine, ...rest }) => rest)(found);
    const forDate = base && !id ? addDays(base.forDate, 7) : base?.forDate ?? nextWeekday(3);
    const sendDefault = new Date(addDays(forDate, -3) + "T16:00:00");
    const start: PackInput = base
      ? { ...base, ...(id ? {} : { week: base.week ? base.week + 1 : null, title: "", scripture: "", opener: "", questions: [], activity: "", closing: "", videoTitle: "", videoUrl: "", files: [], forDate, sendAt: sendDefault.toISOString() }) }
      : { series: "", week: null, title: "", scripture: "", opener: "", questions: [], activity: "", closing: "", videoTitle: "", videoUrl: "", files: [], forDate, sendAt: sendDefault.toISOString(), audience: [] };
    setF(start);
    setFiles(start.files.length ? start.files : []);
  }, [packs.isLoading, packs.data, id, from, f]);

  const save = useAction(async () => {
    if (!f) return;
    const cleanFiles = files.filter((x) => x.name.trim() && x.url.trim()).map((x) => ({ name: x.name.trim(), url: /^https?:\/\//.test(x.url.trim()) ? x.url.trim() : `https://${x.url.trim()}` }));
    const video = f.videoUrl.trim() && !/^https:\/\//.test(f.videoUrl.trim()) ? `https://${f.videoUrl.trim().replace(/^http:\/\//, "")}` : f.videoUrl.trim();
    const p = await api.savePack({ ...f, videoUrl: video, files: cleanFiles, questions: f.questions.map((q) => q.trim()).filter(Boolean) }, id);
    return p;
  }, [packKeys.packs]);

  if (!f) return <Loading />;
  const set = <K extends keyof PackInput>(k: K) => (v: PackInput[K]) => setF({ ...f, [k]: v });
  const openGroups = (groups.data ?? []).filter((g) => g.isOpen);
  const toggleGroup = (gid: string) => set("audience")(f.audience.includes(gid) ? f.audience.filter((x) => x !== gid) : [...f.audience, gid]);
  const sendsNow = new Date(f.sendAt) <= new Date();

  return (
    <>
      <BackButton />
      <h1>{id ? "Edit pack" : "New weekly pack"}</h1>
      <p className="sub">Type it or tap the mic on your phone's keyboard. Leaders see it from the send time.</p>
      <form onSubmit={(e) => {
        e.preventDefault();
        save.mutate(undefined, { onSuccess: (p) => { toast(sendsNow ? "Pack sent to leaders" : "Pack scheduled"); nav(p ? `/packs/${p.id}` : "/week", { replace: true }); } });
      }}>
        <div className="row" style={{ gap: 8 }}>
          <div className="field grow"><label htmlFor="pk-series">Series</label><input id="pk-series" value={f.series} onChange={(e) => set("series")(e.target.value)} placeholder="Unwrapped" /></div>
          <div className="field" style={{ width: 90 }}><label htmlFor="pk-week">Week</label><input id="pk-week" inputMode="numeric" value={f.week ?? ""} onChange={(e) => set("week")(e.target.value ? Number(e.target.value.replace(/\D/g, "")) || null : null)} /></div>
        </div>
        <div className="field"><label htmlFor="pk-title">Topic</label><input id="pk-title" required value={f.title} onChange={(e) => set("title")(e.target.value)} placeholder="The gift of joy" /></div>
        <div className="field"><label htmlFor="pk-scr">{words.quoteLabel}</label><input id="pk-scr" value={f.scripture} onChange={(e) => set("scripture")(e.target.value)} placeholder={words.quoteExample} /></div>
        <div className="field"><label htmlFor="pk-open">Open with</label><textarea id="pk-open" value={f.opener} onChange={(e) => set("opener")(e.target.value)} placeholder="An easy opening question" /></div>
        <div className="field"><label htmlFor="pk-q">Discussion questions (one per line)</label>
          <textarea id="pk-q" style={{ minHeight: 120 }} value={f.questions.join("\n")} onChange={(e) => set("questions")(e.target.value.split("\n"))} /></div>
        <div className="field"><label htmlFor="pk-act">Activity</label><textarea id="pk-act" value={f.activity} onChange={(e) => set("activity")(e.target.value)} /></div>
        <div className="field"><label htmlFor="pk-close">Close</label><textarea id="pk-close" value={f.closing} onChange={(e) => set("closing")(e.target.value)} placeholder="Prayer or challenge" /></div>

        <h2>Training video</h2>
        <div className="field"><label htmlFor="pk-vt">Title</label><input id="pk-vt" value={f.videoTitle} onChange={(e) => set("videoTitle")(e.target.value)} placeholder="Leading through hard questions" /></div>
        <div className="field"><label htmlFor="pk-vu">Link (YouTube, Vimeo, Google Drive…)</label><input id="pk-vu" type="url" inputMode="url" value={f.videoUrl} onChange={(e) => set("videoUrl")(e.target.value)} placeholder="https://" /></div>

        <h2>Content <button type="button" className="link" onClick={() => setFiles([...files, { name: "", url: "" }])}>+ Add a link</button></h2>
        {files.map((x, i) => (
          <div className="card" key={i} style={{ paddingBottom: 4 }}>
            <div className="field"><label htmlFor={`pk-fn${i}`}>Name</label><input id={`pk-fn${i}`} value={x.name} onChange={(e) => setFiles(files.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} placeholder="Message slides" /></div>
            <div className="field"><label htmlFor={`pk-fu${i}`}>Link</label><input id={`pk-fu${i}`} type="url" value={x.url} onChange={(e) => setFiles(files.map((y, j) => (j === i ? { ...y, url: e.target.value } : y)))} placeholder="https://" /></div>
          </div>
        ))}
        {!files.length && <p className="note">Slides, handouts or anything else, as links.</p>}

        <h2>Who and when</h2>
        <div className="btns" style={{ marginBottom: 12 }} role="group" aria-label="Send to">
          <button type="button" className="chip" aria-pressed={!f.audience.length} onClick={() => set("audience")([])}>All leaders</button>
          {openGroups.map((g) => <button type="button" key={g.id} className="chip" aria-pressed={f.audience.includes(g.id)} onClick={() => toggleGroup(g.id)}>{g.name}</button>)}
        </div>
        <div className="field"><label htmlFor="pk-for">Night they lead it</label><input id="pk-for" type="date" required value={f.forDate} onChange={(e) => set("forDate")(e.target.value)} /></div>
        <div className="field"><label htmlFor="pk-send">Leaders see it from</label><input id="pk-send" type="datetime-local" required value={toLocalInput(f.sendAt)} onChange={(e) => e.target.value && set("sendAt")(new Date(e.target.value).toISOString())} /></div>
        <ErrorNote error={save.error} />
        <button className="btn full" disabled={save.isPending || !f.title.trim()}>{save.isPending ? "Saving…" : sendsNow ? "Send to leaders now" : `Schedule for ${whenLabel(f.sendAt)}`}</button>
      </form>
    </>
  );
}
