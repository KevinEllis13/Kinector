import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../data";
import type { Member, ProblemStatus } from "../data";
import { daysSince, initials } from "../lib/format";
import { Icon } from "./Icon";

/** A signed link to a profile photo, cached for most of the hour the link lasts. */
function usePhotoUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ["photo", path],
    queryFn: async () => (await api.photoUrls([path!]))[path!] ?? null,
    enabled: !!path,
    staleTime: 50 * 60_000,
  }).data;
}

export function Avatar({ m, size }: { m: (Pick<Member, "name" | "color"> & { photo?: string | null }) | undefined; size?: "lg" | "sm" }) {
  const url = usePhotoUrl(m?.photo);
  const style: React.CSSProperties = { background: m?.color ?? "var(--mute)" };
  if (url) Object.assign(style, { backgroundImage: `url("${url}")`, backgroundSize: "cover", backgroundPosition: "center" });
  if (size === "sm") Object.assign(style, { width: 34, height: 34, fontSize: 13, border: "2px solid #fff" });
  if (size === "lg") Object.assign(style, { margin: "0 auto 8px" });
  return <div className={`av ${size === "lg" ? "lg" : ""}`} style={style} aria-hidden="true">{url ? null : initials(m?.name ?? "?")}</div>;
}

/** Green under 14 days, yellow 14 to 30, red over 30. */
export function LastBadge({ iso }: { iso: string | undefined }) {
  const d = daysSince(iso);
  if (d === null) return <span className="badge b-r">Never</span>;
  const cls = d < 14 ? "b-g" : d <= 30 ? "b-y" : "b-r";
  return <span className={`badge ${cls}`}>{d === 0 ? "Today" : `${d}d ago`}</span>;
}

export function StatusBadge({ s }: { s: ProblemStatus }) {
  const cls = s === "New" ? "b-o" : s === "In progress" ? "b-b" : "b-g";
  return <span className={`badge ${cls}`}>{s}</span>;
}

export function BackButton({ to }: { to?: string }) {
  const nav = useNavigate();
  return (
    <button className="back" onClick={() => (to ? nav(to) : nav(-1))}>
      <Icon name="left" size={20} /> Back
    </button>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <>
      <h2>{title} {action}</h2>
      {children}
    </>
  );
}

export function Loading() {
  return <div className="spin" role="status">Loading…</div>;
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return <p className="err" role="alert">{error instanceof Error ? error.message : String(error)}</p>;
}

export function MicButton({ onClick, label, small }: { onClick: () => void; label: string; small?: boolean }) {
  return (
    <button className="mic" style={small ? { width: 46, height: 46 } : undefined} onClick={onClick} aria-label={label}>
      <Icon name="mic" />
    </button>
  );
}
