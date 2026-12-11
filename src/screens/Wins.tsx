import { useState } from "react";
import { api, type Win } from "../data";
import { keys, useAction, useMemberLookup, useWins } from "../data/hooks";
import { relTime } from "../lib/format";
import { Avatar, Loading } from "../components/bits";
import { PhotoStrip } from "../photos/Photos";
import { Icon } from "../components/Icon";
import { ShareWinSheet } from "../voice/flows";

export function WinCard({ w }: { w: Win }) {
  const who = useMemberLookup();
  const by = who(w.byMemberId);
  const cheer = useAction(() => api.toggleCheer(w.id), [keys.wins]);
  return (
    <div className="card">
      <div className="row">
        <Avatar m={by} />
        <div className="grow"><div className="ttl">{by?.name ?? "Someone"}</div><div className="meta">{by?.title ? `${by.title} · ` : ""}{relTime(w.createdAt)}</div></div>
      </div>
      <p style={{ margin: "10px 0" }}>{w.body}</p>
      <PhotoStrip paths={w.photos} />
      <button className={`btn sm ${w.cheeredByMe ? "" : "line"}`} onClick={() => cheer.mutate(undefined)} aria-pressed={w.cheeredByMe} aria-label={`Cheer, ${w.cheers} so far`}>
        <Icon name="heart" size={16} style={{ verticalAlign: -3 }} /> {w.cheers}
      </button>
    </div>
  );
}

export function Wins() {
  const wins = useWins();
  const [sharing, setSharing] = useState(false);
  return (
    <>
      <h1>Wins</h1>
      <p className="sub">Good things happening. Seen by the whole ministry.</p>
      <button className="btn full" style={{ marginBottom: 12 }} onClick={() => setSharing(true)}>
        <Icon name="mic" size={18} style={{ verticalAlign: -3 }} /> Share a win
      </button>
      {wins.isLoading ? <Loading /> : wins.data?.length ? wins.data.map((w) => <WinCard key={w.id} w={w} />) : <p className="empty">No wins yet. Be the first!</p>}
      {sharing && <ShareWinSheet onClose={() => setSharing(false)} />}
    </>
  );
}
