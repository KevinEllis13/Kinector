// Reported messages and wins. Staff see their own team's; the owner console shows every team's.
import { useQuery } from "@tanstack/react-query";
import { useMe } from "../auth/AuthProvider";
import { api, type Report } from "../data";
import { chatKeys, keys, useAction } from "../data/hooks";
import { isStaff, relTime } from "../lib/format";
import { ErrorNote, Loading } from "../components/bits";

export const useReports = (on = true) => useQuery({ queryKey: ["reports"], queryFn: api.listReports, enabled: on });
const KIND: Record<Report["kind"], string> = { chat: "Chat message", win: "Win", reply: "Reply to a problem" };

export function Reports() {
  const { member, church } = useMe();
  const { data, isLoading, error } = useReports(isStaff(member.role));
  if (!isStaff(member.role)) return <p className="empty">Only staff can see reports.</p>;
  return (
    <>
      <h1>Reports</h1>
      <p className="sub">Messages and wins someone on your team flagged. Please look within a day. To remove a person from the team, open their page in Leaders.</p>
      {isLoading ? <Loading /> : <ReportList list={(data ?? []).filter((r) => r.churchId === church.id)} />}
      <ErrorNote error={error} />
    </>
  );
}

export function ReportList({ list, showTeam }: { list: Report[]; showTeam?: boolean }) {
  const act = useAction(({ id, remove }: { id: string; remove: boolean }) => api.resolveReport(id, remove), [["reports"], keys.wins, chatKeys.list, ["chatMessages"]]);
  if (!list.length) return <p className="empty">Nothing has been reported.</p>;
  return (
    <>
      <ErrorNote error={act.error} />
      {list.map((r) => (
        <div key={r.id} className="card">
          <div className="row">
            <div className="grow ttl">{r.reason}</div>
            <span className={`badge ${r.status === "open" ? "b-o" : "b-g"}`}>{r.status === "open" ? "New" : r.status === "removed" ? "Removed" : "Kept"}</span>
          </div>
          <div className="meta">{KIND[r.kind]} by {r.aboutName || "someone who left"}{showTeam ? ` · ${r.teamName}` : ""} · {relTime(r.createdAt)}</div>
          <p className="quote" style={{ whiteSpace: "pre-wrap" }}>{r.excerpt}</p>
          {r.status === "open" && (
            <div className="btns">
              <button className="btn sm danger" disabled={act.isPending} onClick={() => act.mutate({ id: r.id, remove: true })}>Take it down</button>
              <button className="btn line sm" disabled={act.isPending} onClick={() => act.mutate({ id: r.id, remove: false })}>It's fine, keep it</button>
            </div>
          )}
        </div>
      ))}
    </>
  );
}
