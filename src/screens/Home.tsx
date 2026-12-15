import { useState } from "react";
import { Link } from "react-router-dom";
import { useFeatures, useMe, useWords } from "../auth/AuthProvider";
import { useAttendanceSince, useLastConnected, useMembers, usePackProgress, usePacks, useProblems, useWins } from "../data/hooks";
import { addDays, dayLabel, daysSince, firstName, greeting, isOversight, isStaff, localDate, relTime, whenLabel } from "../lib/format";
import { currentPack, missingStreak, weeklyTotals } from "../lib/week";
import type { Member, Pack } from "../data";
import { useStudents } from "../data/hooks";
import { Avatar, LastBadge, Loading, StatusBadge } from "../components/bits";
import { Icon } from "../components/Icon";
import { RaiseProblemSheet, ShareWinSheet } from "../voice/flows";
import { WinCard } from "./Wins";
import { visibleLeaders } from "./Leaders";
import { useUnreadTexts } from "./Texts";
import { listName, listsFor } from "../lib/words";
import { TaskRow } from "./Plan";
import { GoalRow } from "./Goals";
import { NotificationNudge } from "../components/Notifications";
import { FocusCard, QuestionsCard, VideoPrompt, WeekEvents } from "./ThisWeek";
import { useGoals, useTasks } from "../data/hooks";

export function Home() {
  const { member } = useMe();
  return isOversight(member.role) ? <StaffHome /> : <LeaderHome />;
}

function StaffHome() {
  const { member, church } = useMe();
  const members = useMembers();
  const last = useLastConnected();
  const problems = useProblems();
  const wins = useWins();
  const packs = usePacks();
  const nights = useAttendanceSince(addDays(localDate(), -7 * 13));
  const f = useFeatures();
  if (members.isLoading || problems.isLoading) return <Loading />;

  const leaders = visibleLeaders(member, members.data ?? []);
  const myLeaderIds = new Set(leaders.filter((m) => m.role === "leader").map((m) => m.id));
  const totals = weeklyTotals((nights.data ?? []).filter((n) => myLeaderIds.has(n.leaderMemberId)));
  const lastT = totals[totals.length - 1];
  const prevT = totals[totals.length - 2];
  const pack = currentPack(packs.data ?? []);
  const nextScheduled = (packs.data ?? []).filter((p) => p.sendAt > new Date().toISOString()).sort((a, b) => a.sendAt.localeCompare(b.sendAt))[0];
  const need = leaders
    .map((m) => ({ m, d: daysSince(last.data?.[m.id]) }))
    .filter((x) => x.d === null || x.d > 30)
    .sort((a, b) => (b.d ?? 9999) - (a.d ?? 9999));
  const open = (problems.data ?? []).filter((p) => p.status !== "Resolved");
  const urgent = open.find((p) => p.urgency === "Urgent");
  const from = (id: string) => (members.data ?? []).find((m) => m.id === id);
  const notJoined = leaders.filter((m) => !m.joined).length;
  const today = new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

  return (
    <>
      <h1>{greeting()}, {firstName(member.name)}</h1>
      <p className="sub">{church.ministry} · {today}</p>
      <NotificationNudge />

      {urgent && (
        <Link className="card tap urgent" to={`/problems/${urgent.id}`}>
          <div className="row">
            <span style={{ color: "var(--red)" }}><Icon name="alert" size={26} /></span>
            <div className="grow">
              <div className="ttl">Urgent: {urgent.title}</div>
              <div className="meta">From {from(urgent.fromMemberId)?.name ?? "a leader"} · {relTime(urgent.createdAt)} · all coordinators notified</div>
            </div>
          </div>
        </Link>
      )}

      {f.focus && <FocusCard />}
      {f.packs && <QuestionsCard />}
      {f.calendar && <WeekEvents />}

      <div className="tiles">
        <Link className="tile" to="/problems"><span>Open problems</span><b>{open.length}</b>
          <em style={{ color: "var(--red)" }}>{open.filter((p) => p.urgency === "Urgent").length} urgent</em></Link>
        <Link className="tile" to="/leaders"><span>Need a check-in</span><b>{need.length}</b><em className="meta">over 30 days</em></Link>
        <Link className="tile" to="/leaders"><span>{member.role === "coordinator" ? "Your leaders" : "Team"}</span><b>{leaders.length}</b>
          <em className="meta">{notJoined ? `${notJoined} not signed in yet` : "everyone signed in"}</em></Link>
        {f.attendance && <Link className="tile" to="/attendance"><span>{lastT ? dayLabel(lastT.date).split(",")[0] + " attendance" : "Attendance"}</span><b>{lastT?.total ?? "–"}</b>
          {lastT && prevT ? <em style={{ color: lastT.total >= prevT.total ? "var(--grn)" : "var(--red)" }}>{lastT.total >= prevT.total ? "+" : ""}{lastT.total - prevT.total} from the week before</em> : <em className="meta">no data yet</em>}</Link>}
      </div>

      {f.texts && isStaff(member.role) && <TextsCard />}
      {f.assistant && isStaff(member.role) && (
        <Link className="card tap" to="/assistant">
          <div className="row"><span style={{ fontSize: 24 }} aria-hidden>✨</span>
            <div className="grow"><div className="ttl">Assistant</div><div className="meta">Draft replies and reach out to families</div></div>
            <Icon name="chev" size={18} /></div>
        </Link>
      )}

      <h2>Leaders to connect with <Link className="link" to="/leaders">All leaders</Link></h2>
      <div className="list">
        {need.length ? need.slice(0, 5).map(({ m }) => (
          <Link key={m.id} className="li" to={`/leaders/${m.id}`}>
            <Avatar m={m} /><div className="grow"><div className="ttl">{m.name}</div><div className="meta">{m.title}</div></div>
            <LastBadge iso={last.data?.[m.id]} />
          </Link>
        )) : <div className="li">Everyone is connected. Nice work!</div>}
      </div>

      {f.packs && <>
      <h2>This week's leader pack <Link className="link" to="/week">All packs</Link></h2>
      {pack ? <StaffPackCard p={pack} leaders={leaders} /> : <Link className="card tap" to="/packs/new"><div className="ttl">No pack this week yet</div><div className="meta">Write the guide leaders get before they lead</div></Link>}
      {nextScheduled && nextScheduled.id !== pack?.id && <p className="note">Next: “{nextScheduled.title}” sends {whenLabel(nextScheduled.sendAt)}.</p>}
      </>}

      <h2>Problems <Link className="link" to="/problems">Inbox</Link></h2>
      <div className="list">
        {open.length ? open.slice(0, 3).map((p) => (
          <Link key={p.id} className="li" to={`/problems/${p.id}`}>
            <Avatar m={from(p.fromMemberId)} />
            <div className="grow"><div className="ttl">{p.title}</div><div className="meta">{from(p.fromMemberId)?.name} · {relTime(p.createdAt)}</div></div>
            <StatusBadge s={p.status} />
          </Link>
        )) : <div className="li">No open problems.</div>}
      </div>

      {f.tasks && <MyTasks />}
      {f.goals && <GoalsCard />}

      {f.wins && wins.data?.[0] && (
        <>
          <h2>Latest win <Link className="link" to="/wins">Wins feed</Link></h2>
          <WinCard w={wins.data[0]} />
        </>
      )}
    </>
  );
}

function MyTasks() {
  const { member } = useMe();
  const tasks = useTasks();
  const mine = (tasks.data ?? []).filter((t) => !t.done && t.assigneeMemberId === member.id)
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
  if (!mine.length) return null;
  return (
    <>
      <h2>My tasks <Link className="link" to="/tasks">All tasks</Link></h2>
      <div className="list">{mine.slice(0, 4).map((t) => <TaskRow key={t.id} t={t} showWho={false} />)}</div>
    </>
  );
}

function GoalsCard() {
  const goals = useGoals();
  if (!goals.data?.length) return null;
  return (
    <>
      <h2>Goals <Link className="link" to="/goals">All goals</Link></h2>
      <div className="card" style={{ display: "grid", gap: 12 }}>{goals.data.slice(0, 2).map((g) => <GoalRow key={g.id} g={g} />)}</div>
    </>
  );
}

function TextsCard() {
  const unread = useUnreadTexts();
  const w = useWords();
  const type = useMe().church.type;
  const lists = listsFor(type).map((l) => listName(l, type)).join(", ");
  return (
    <Link className="card tap" style={{ marginTop: 10 }} to="/texts">
      <div className="row">
        <span style={{ color: "var(--priText)" }}><Icon name="sms" size={26} /></span>
        <div className="grow"><div className="ttl">Text {w.people} or {w.families}</div>
          <div className="meta">{unread ? `${unread} new ${unread === 1 ? "reply" : "replies"}` : lists}</div></div>
        {unread ? <span className="badge b-o">{unread}</span> : <Icon name="chev" size={18} />}
      </div>
    </Link>
  );
}

function StaffPackCard({ p, leaders }: { p: Pack; leaders: Member[] }) {
  const progress = usePackProgress(p.id);
  const aud = leaders.filter((m) => m.role === "leader" && (!p.audience.length || (m.groupId && p.audience.includes(m.groupId))));
  const opened = aud.filter((m) => progress.data?.some((x) => x.memberId === m.id && x.opened)).length;
  return (
    <Link className="card tap" to={`/packs/${p.id}`}>
      <div className="ttl">{p.series ? `${p.series}${p.week ? `, week ${p.week}` : ""}: ` : ""}{p.title}</div>
      <div className="meta">For {dayLabel(p.forDate)}</div>
      <div className="meter"><i style={{ width: `${aud.length ? (opened / aud.length) * 100 : 0}%` }} /></div>
      <div className="meta">{opened} of {aud.length} leaders opened it</div>
    </Link>
  );
}

function LeaderHome() {
  const { member } = useMe();
  const problems = useProblems();
  const wins = useWins();
  const packs = usePacks();
  const students = useStudents();
  const nights = useAttendanceSince(addDays(localDate(), -7 * 13));
  const [sheet, setSheet] = useState<"problem" | "win" | null>(null);
  const f = useFeatures();
  const mine = (problems.data ?? []).filter((p) => p.status !== "Resolved");
  const pack = currentPack(packs.data ?? []);
  const team = useMembers();
  const missing = missingStreak((students.data ?? []).filter((x) => x.leaderMemberId === member.id), (nights.data ?? []).filter((n) => n.leaderMemberId === member.id));

  if (team.isLoading) return <Loading />;
  return (
    <>
      <h1>Hey {firstName(member.name)} 👋</h1>
      <p className="sub">Here's your week{member.title ? ` · ${member.title}` : ""}</p>
      <NotificationNudge />
      {f.packs && <VideoPrompt pack={pack} />}
      {f.focus && <FocusCard />}
      <div className="quick">
        <button onClick={() => setSheet("problem")}><i style={{ background: "var(--accSoft)", color: "#d94e22" }}><Icon name="mic" /></i>Raise a problem</button>
        {f.wins && <button onClick={() => setSheet("win")}><i style={{ background: "var(--yelSoft)", color: "var(--yel)" }}><Icon name="star" /></i>Share a win</button>}
        {f.attendance && <Link to="/attendance"><i style={{ background: "var(--grnSoft)", color: "var(--grn)" }}><Icon name="roll" /></i>Attendance</Link>}
      </div>

      {f.packs && <>
      <h2>This week's pack</h2>
      {pack ? (
        <Link className="card tap" to="/week">
          <span className="badge b-o">For {dayLabel(pack.forDate)}</span>
          <div className="ttl" style={{ marginTop: 8, fontSize: 18 }}>{pack.title}</div>
          <div className="meta">{[pack.series && `${pack.series}${pack.week ? `, week ${pack.week}` : ""}`, pack.scripture].filter(Boolean).join(" · ")}</div>
          <div className="meta" style={{ marginTop: 8 }}>
            {(pack.videoTitle || pack.videoUrl) && <>{pack.mine.watched ? "✓" : "○"} Training video &nbsp; </>}{pack.mine.read ? "✓" : "○"} Read the guide
          </div>
        </Link>
      ) : <p className="sub">Your guide for the next night shows up here before you lead.</p>}
      </>}
      {f.attendance && missing.map(({ student, missed }) => (
        <Link key={student.id} className="card tap" to="/attendance" style={{ borderColor: "var(--yel)", background: "var(--yelSoft)", fontSize: 15 }}>
          <b>{student.name}</b> has missed {missed} weeks in a row. Reach out this week?
        </Link>
      ))}

      {f.calendar && <WeekEvents />}
      {f.tasks && <MyTasks />}

      <h2>My open problems <Link className="link" to="/problems">All</Link></h2>
      <div className="list">
        {mine.length ? mine.map((p) => (
          <Link key={p.id} className="li" to={`/problems/${p.id}`}>
            <div className="grow"><div className="ttl">{p.title}</div><div className="meta">{relTime(p.createdAt)}{p.replyCount ? ` · ${p.replyCount} repl${p.replyCount > 1 ? "ies" : "y"}` : ""}</div></div>
            <StatusBadge s={p.status} />
          </Link>
        )) : <div className="li meta">Nothing open. Tap "Raise a problem" any time you need help.</div>}
      </div>

      {f.wins && wins.data?.[0] && (
        <>
          <h2>Latest win <Link className="link" to="/wins">Wins feed</Link></h2>
          <WinCard w={wins.data[0]} />
        </>
      )}

      {sheet === "problem" && <RaiseProblemSheet onClose={() => setSheet(null)} />}
      {sheet === "win" && <ShareWinSheet onClose={() => setSheet(null)} />}
    </>
  );
}
