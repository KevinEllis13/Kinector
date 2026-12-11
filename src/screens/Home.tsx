import { useState } from "react";
import { Link } from "react-router-dom";
import { useMe } from "../auth/AuthProvider";
import { useLastConnected, useMembers, useProblems, useWins } from "../data/hooks";
import { daysSince, firstName, greeting, isOversight, relTime } from "../lib/format";
import { Avatar, LastBadge, Loading, StatusBadge } from "../components/bits";
import { Icon } from "../components/Icon";
import { RaiseProblemSheet, ShareWinSheet } from "../voice/flows";
import { WinCard } from "./Wins";
import { visibleLeaders } from "./Leaders";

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
  if (members.isLoading || problems.isLoading) return <Loading />;

  const leaders = visibleLeaders(member, members.data ?? []);
  const need = leaders
    .map((m) => ({ m, d: daysSince(last.data?.[m.id]) }))
    .filter((x) => x.d === null || x.d > 30)
    .sort((a, b) => (b.d ?? 9999) - (a.d ?? 9999));
  const open = (problems.data ?? []).filter((p) => p.status !== "Resolved");
  const urgent = open.find((p) => p.urgency === "Urgent");
  const from = (id: string) => (members.data ?? []).find((m) => m.id === id);
  const monthAgo = new Date(Date.now() - 30 * 864e5).toISOString();
  const recentWins = (wins.data ?? []).filter((w) => w.createdAt > monthAgo).length;
  const notJoined = leaders.filter((m) => !m.joined).length;
  const today = new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

  return (
    <>
      <h1>{greeting()}, {firstName(member.name)}</h1>
      <p className="sub">{church.ministry} · {today}</p>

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

      <div className="tiles">
        <Link className="tile" to="/problems"><span>Open problems</span><b>{open.length}</b>
          <em style={{ color: "var(--red)" }}>{open.filter((p) => p.urgency === "Urgent").length} urgent</em></Link>
        <Link className="tile" to="/leaders"><span>Need a check-in</span><b>{need.length}</b><em className="meta">over 30 days</em></Link>
        <Link className="tile" to="/leaders"><span>{member.role === "coordinator" ? "Your leaders" : "Team"}</span><b>{leaders.length}</b>
          <em className="meta">{notJoined ? `${notJoined} not signed in yet` : "everyone signed in"}</em></Link>
        <Link className="tile" to="/wins"><span>Wins</span><b>{recentWins}</b><em className="meta">last 30 days</em></Link>
      </div>

      <h2>Leaders to connect with <Link className="link" to="/leaders">All leaders</Link></h2>
      <div className="list">
        {need.length ? need.slice(0, 5).map(({ m }) => (
          <Link key={m.id} className="li" to={`/leaders/${m.id}`}>
            <Avatar m={m} /><div className="grow"><div className="ttl">{m.name}</div><div className="meta">{m.title}</div></div>
            <LastBadge iso={last.data?.[m.id]} />
          </Link>
        )) : <div className="li">Everyone is connected. Nice work!</div>}
      </div>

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

      {wins.data?.[0] && (
        <>
          <h2>Latest win <Link className="link" to="/wins">Wins feed</Link></h2>
          <WinCard w={wins.data[0]} />
        </>
      )}
    </>
  );
}

function LeaderHome() {
  const { member } = useMe();
  const problems = useProblems();
  const wins = useWins();
  const [sheet, setSheet] = useState<"problem" | "win" | null>(null);
  const mine = (problems.data ?? []).filter((p) => p.status !== "Resolved");

  return (
    <>
      <h1>Hey {firstName(member.name)} 👋</h1>
      <p className="sub">Here's your week{member.title ? ` · ${member.title}` : ""}</p>
      <div className="quick">
        <button onClick={() => setSheet("problem")}><i style={{ background: "var(--accSoft)", color: "#d94e22" }}><Icon name="mic" /></i>Raise a problem</button>
        <button onClick={() => setSheet("win")}><i style={{ background: "var(--yelSoft)", color: "var(--yel)" }}><Icon name="star" /></i>Share a win</button>
        <Link to="/profile" style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 16, padding: "12px 6px", display: "flex", flexDirection: "column", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, color: "inherit", textDecoration: "none" }}>
          <i style={{ background: "var(--priSoft)", color: "var(--priText)", width: 40, height: 40, borderRadius: 12, display: "grid", placeItems: "center" }}><Icon name="user" size={22} /></i>My profile
        </Link>
      </div>

      <h2>My open problems <Link className="link" to="/problems">All</Link></h2>
      <div className="list">
        {mine.length ? mine.map((p) => (
          <Link key={p.id} className="li" to={`/problems/${p.id}`}>
            <div className="grow"><div className="ttl">{p.title}</div><div className="meta">{relTime(p.createdAt)}{p.replyCount ? ` · ${p.replyCount} repl${p.replyCount > 1 ? "ies" : "y"}` : ""}</div></div>
            <StatusBadge s={p.status} />
          </Link>
        )) : <div className="li meta">Nothing open. Tap "Raise a problem" any time you need help.</div>}
      </div>

      {wins.data?.[0] && (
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
