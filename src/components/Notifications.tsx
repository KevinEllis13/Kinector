// Turning phone notifications on or off, with iPhone steps when the app isn't on the Home Screen yet.
import { useEffect, useState } from "react";
import { api } from "../data";
import { pushState, turnOff, turnOn, type PushState } from "../lib/push";
import { ErrorNote } from "./bits";
import { useToast } from "./Toast";

const DISMISS = "kinector-push-later";

function usePushState() {
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    void pushState().then(setState).catch(() => setState("unsupported"));
  }, []);
  return [state, setState] as const;
}

function InstallSteps() {
  return (
    <ol style={{ margin: "6px 0 0", paddingLeft: 20, fontSize: 15 }}>
      <li>In Safari, tap the Share button (square with an arrow).</li>
      <li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
      <li>Open Kinector from your Home Screen and turn notifications on here.</li>
    </ol>
  );
}

/** For My profile: the full on/off control. */
export function NotificationSettings() {
  const [state, setState] = usePushState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const toast = useToast();

  async function run(fn: () => Promise<PushState>, done: string) {
    setBusy(true);
    setError(null);
    try {
      const s = await fn();
      setState(s);
      if (s === "on" || s === "off") toast(done);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <div className="ttl">Phone notifications</div>
      <div className="meta">New problems, replies, chat messages, tasks and weekly packs.</div>
      {api.mode === "demo" && <p className="note">Notifications work in the real app, not this demo.</p>}
      {state === "needs-install" && <><p className="meta" style={{ marginTop: 6 }}>On iPhone, add Kinector to your Home Screen first:</p><InstallSteps /></>}
      {state === "unsupported" && api.mode !== "demo" && <p className="note">This browser can't show notifications. Try Safari on iPhone or Chrome on Android.</p>}
      {state === "blocked" && <p className="note">Notifications are blocked. Turn them on for Kinector in your phone's Settings, then come back.</p>}
      {(state === "off" || state === "on") && (
        <div className="btns" style={{ marginTop: 8 }}>
          {state === "off"
            ? <button className="btn sm" disabled={busy} onClick={() => void run(turnOn, "Notifications on")}>{busy ? "Turning on…" : "Turn on"}</button>
            : <>
                <button className="btn ghost sm" disabled={busy} onClick={() => void run(async () => { const n = await api.testPush(); toast(n ? "Test sent" : "No phones got it"); return "on"; }, "")}>Send a test</button>
                <button className="btn line sm" disabled={busy} onClick={() => void run(turnOff, "Notifications off")}>Turn off</button>
              </>}
        </div>
      )}
      <ErrorNote error={error} />
    </div>
  );
}

/** For Home: a one-time nudge until they turn it on or say later. */
export function NotificationNudge() {
  const [state, setState] = usePushState();
  const [hidden, setHidden] = useState(() => localStorage.getItem(DISMISS) === "1");
  const [error, setError] = useState<unknown>(null);
  if (api.mode === "demo" || hidden || (state !== "off" && state !== "needs-install")) return null;
  const later = () => { localStorage.setItem(DISMISS, "1"); setHidden(true); };
  return (
    <div className="card" style={{ borderColor: "var(--pri)" }}>
      <div className="ttl">Get notified on your phone</div>
      <div className="meta">Know right away when there's a problem, a reply or a message.</div>
      {state === "needs-install" && <InstallSteps />}
      <div className="btns" style={{ marginTop: 8 }}>
        {state === "off" && <button className="btn sm" onClick={async () => { try { setState(await turnOn()); } catch (e) { setError(e); } }}>Turn on</button>}
        <button className="btn line sm" onClick={later}>Later</button>
      </div>
      <ErrorNote error={error} />
    </div>
  );
}
