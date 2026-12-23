// Owner console: only for the people who run Kinector itself (Kevin Ellis).
// Approve new teams and set their plan, follow up on website requests, answer help questions.
import { NavLink, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useMe } from "../auth/AuthProvider";
import { api, type AccessRequest, type OwnerTeam, type Plan, type TeamStatus } from "../data";
import { useAction } from "../data/hooks";
import { formatPhone, relTime } from "../lib/format";
import { PLANS } from "../lib/plans";
import { wordsFor } from "../lib/words";
import { ErrorNote, Loading } from "../components/bits";
import { ReportList, useReports } from "./Reports";
import { HelpList, useHelpList } from "./Help";

const ownerKeys = { teams: ["ownerTeams"] as const, requests: ["accessRequests"] as const };

export function Owner() {
  const { isOwner } = useMe();
  const { tab = "teams" } = useParams();
  const teams = useQuery({ queryKey: ownerKeys.teams, queryFn: api.ownerTeams, enabled: !!isOwner });
  const requests = useQuery({ queryKey: ownerKeys.requests, queryFn: api.accessRequests, enabled: !!isOwner });
  const help = useHelpList();
  const reports = useReports(!!isOwner);
  if (!isOwner) return <p className="empty">This page is only for the Kinector team.</p>;

  const pending = (teams.data ?? []).filter((t) => t.status === "pending").length;
  const fresh = (requests.data ?? []).filter((r) => r.status === "new").length;
  const open = (help.data ?? []).filter((h) => h.status === "open").length;
  const count = (n: number) => (n ? ` (${n})` : "");

  return (
    <>
      <h1>Owner console</h1>
      <p className="sub">Only you see this. See every team, set plans, follow up on early-access requests, and answer help questions. New teams start right away; turn one off here if needed.</p>
      <div className="seg" role="tablist">
        <NavLink to="/owner" end className="chip" role="tab">Teams{count(pending)}</NavLink>
        <NavLink to="/owner/requests" className="chip" role="tab">Requests{count(fresh)}</NavLink>
        <NavLink to="/owner/help" className="chip" role="tab">Help{count(open)}</NavLink>
        <NavLink to="/owner/reports" className="chip" role="tab">Reports{count((reports.data ?? []).filter((r) => r.status === "open").length)}</NavLink>
      </div>
      {tab === "teams" && (teams.isLoading ? <Loading /> : <Teams list={teams.data ?? []} />)}
      {tab === "requests" && (requests.isLoading ? <Loading /> : <Requests list={requests.data ?? []} />)}
      {tab === "help" && (help.isLoading ? <Loading /> : <HelpList items={help.data ?? []} base="/owner/help" />)}
      {tab === "reports" && (reports.isLoading ? <Loading /> : <ReportList list={reports.data ?? []} showTeam />)}
      <ErrorNote error={teams.error ?? requests.error ?? help.error} />
    </>
  );
}

const TEAM_STATUS: Record<TeamStatus, [string, string]> = {
  pending: ["Waiting for you", "var(--accSoft)"],
  approved: ["Approved", "var(--priSoft)"],
  declined: ["Declined", "var(--line)"],
};

function Teams({ list }: { list: OwnerTeam[] }) {
  const set = useAction(({ id, patch }: { id: string; patch: Parameters<typeof api.setTeam>[1] }) => api.setTeam(id, patch), [ownerKeys.teams]);
  if (!list.length) return <p className="empty">No teams yet.</p>;
  return (
    <>
      <ErrorNote error={set.error} />
      {list.map((t) => (
        <div key={t.id} className="card">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
            <b style={{ fontSize: 17 }}>{t.name}</b>
            <span className="badge" style={{ background: TEAM_STATUS[t.status][1] }}>{TEAM_STATUS[t.status][0]}</span>
          </div>
          <div className="meta">
            {wordsFor(t.type).typeLabel} · {t.people} {t.people === 1 ? "person" : "people"} · started {relTime(t.createdAt)}
          </div>
          <div className="meta">Admin: {t.adminName || "—"}{t.adminPhone ? ` · ${formatPhone(t.adminPhone)}` : ""}</div>
          {t.status === "pending" ? (
            <div className="btns" style={{ marginTop: 10 }}>
              <button className="btn sm" disabled={set.isPending} onClick={() => set.mutate({ id: t.id, patch: { status: "approved" } })}>Approve</button>
              <button className="btn sm line" disabled={set.isPending} onClick={() => set.mutate({ id: t.id, patch: { status: "declined" } })}>Decline</button>
            </div>
          ) : (
            <div className="btns" style={{ marginTop: 10, alignItems: "center" }}>
              <label className="meta" htmlFor={`plan-${t.id}`}>Plan</label>
              <select id={`plan-${t.id}`} className="chip" value={t.plan} disabled={set.isPending}
                onChange={(e) => set.mutate({ id: t.id, patch: { plan: e.target.value as Plan } })}>
                {PLANS.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
              </select>
              <label className="meta" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input type="checkbox" checked={t.founding} disabled={set.isPending}
                  onChange={(e) => set.mutate({ id: t.id, patch: { founding: e.target.checked } })} />
                Founding (half off)
              </label>
              <button className="btn sm ghost" disabled={set.isPending}
                onClick={() => set.mutate({ id: t.id, patch: { status: t.status === "approved" ? "declined" : "approved" } })}>
                {t.status === "approved" ? "Turn off" : "Approve"}
              </button>
            </div>
          )}
        </div>
      ))}
    </>
  );
}

const REQ_LABEL: Record<AccessRequest["status"], string> = { new: "New", contacted: "Contacted", done: "Set up" };

function Requests({ list }: { list: AccessRequest[] }) {
  const set = useAction(({ id, status }: { id: string; status: AccessRequest["status"] }) => api.setRequestStatus(id, status), [ownerKeys.requests]);
  if (!list.length) return <p className="empty">No early-access requests yet. They show up here when someone fills in the form on the website.</p>;
  return (
    <>
      <ErrorNote error={set.error} />
      {list.map((r) => (
        <div key={r.id} className="card">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
            <b style={{ fontSize: 17 }}>{r.team}</b>
            <span className="badge" style={{ background: r.status === "new" ? "var(--accSoft)" : "var(--priSoft)" }}>{REQ_LABEL[r.status]}</span>
          </div>
          <div className="meta">{r.name} · {[r.teamType, r.size].filter(Boolean).join(" · ")} · {relTime(r.createdAt)}</div>
          <div style={{ fontSize: 15, marginTop: 4 }}>
            <a href={`mailto:${r.email}?subject=${encodeURIComponent("Getting started with Kinector")}`}>{r.email}</a>
            {r.phone && <> · <a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`}>{r.phone}</a></>}
          </div>
          {r.notes && <p style={{ margin: "6px 0 0", fontSize: 15, whiteSpace: "pre-wrap" }}>{r.notes}</p>}
          <div className="btns" style={{ marginTop: 10 }}>
            {(["new", "contacted", "done"] as const).map((s) => (
              <button key={s} className="chip" aria-pressed={r.status === s} disabled={set.isPending} onClick={() => set.mutate({ id: r.id, status: s })}>{REQ_LABEL[s]}</button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
