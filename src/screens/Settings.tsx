// Settings (main admin): turn extra features on or off so the app fits any size of team.
import { useState } from "react";
import { useAuth, useMe } from "../auth/AuthProvider";
import { api, type Feature } from "../data";
import { FEATURES, isOn } from "../lib/features";
import { ErrorNote } from "../components/bits";
import { useToast } from "../components/Toast";

export function Settings() {
  const me = useMe();
  const { setMe } = useAuth();
  const toast = useToast();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<Feature | null>(null);
  if (me.member.role !== "admin") return <p className="empty">Only the main admin can change settings.</p>;

  async function flip(f: Feature, on: boolean) {
    setBusy(f);
    setError(null);
    const features = { ...(me.church.features ?? {}), [f]: on };
    try {
      await api.saveFeatures(features);
      setMe({ ...me, church: { ...me.church, features } });
      toast(`${FEATURES.find((x) => x.key === f)!.label} ${on ? "on" : "off"}`);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <h1>Settings</h1>
      <p className="sub">Turn off what your team doesn't need. It disappears for everyone, and nothing is deleted. You can turn it back on any time.</p>
      <div className="list">
        {FEATURES.map((f) => {
          const on = isOn(me.church, f.key);
          return (
            <label key={f.key} className="li" style={{ cursor: "pointer" }}>
              <div className="grow"><div className="ttl">{f.label}</div><div className="meta">{f.about}</div></div>
              <input type="checkbox" role="switch" className="switch" aria-label={f.label} checked={on} disabled={busy === f.key}
                onChange={(e) => { const v = e.target.checked; void flip(f.key, v); }} />
            </label>
          );
        })}
      </div>
      <ErrorNote error={error} />
      <p className="note">Problems, leaders and check-ins are always on.</p>
    </>
  );
}
