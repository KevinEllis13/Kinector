import { useState } from "react";
import { api } from "../data";
import { useAuth } from "../auth/AuthProvider";
import { formatPhone } from "../lib/format";
import type { OrgType } from "../data";
import { APP_NAME, ORG_TYPES, TAGLINE, WORDS, wordsFor } from "../lib/words";
import { ErrorNote } from "../components/bits";

type Step = "phone" | "code" | "pick" | "not-invited" | "new-church";

export function SignIn() {
  const { setMe } = useAuth();
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [church, setChurch] = useState<{ church: string; ministry: string; name: string; type: OrgType }>({ church: "", ministry: "", name: "", type: "church" });
  const w = wordsFor(church.type);
  const [note, setNote] = useState("");

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }

  const sendCode = () => run(async () => {
    await api.sendCode(phone);
    setCode("");
    setStep("code");
  });

  const verify = () => run(async () => {
    const r = await api.verifyCode(phone, code);
    if (r.kind === "ok") setMe(r.me);
    else if (r.kind === "pick-role") setStep("pick");
    else setStep("not-invited");
  });

  let body;
  if (step === "phone") {
    body = (
      <form onSubmit={(e) => { e.preventDefault(); sendCode(); }}>
        <div className="field">
          <label htmlFor="si-phone">Your mobile number</label>
          <input id="si-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(555) 340-1193"
            value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} />
        </div>
        <button className="btn full" disabled={busy}>{busy ? "Sending…" : "Text me a code"}</button>
        <p className="note center">Only people your team invites can sign in. Message and data rates may apply.</p>
        <p className="note center"><a href="/welcome/">New to Kinector? See what it does and get early access</a></p>
      </form>
    );
  } else if (step === "code") {
    body = (
      <form onSubmit={(e) => { e.preventDefault(); verify(); }}>
        <p className="sub center">We texted a 6-digit code to <b>{formatPhone(phone)}</b>.</p>
        <div className="field">
          <label htmlFor="si-code">Code</label>
          <input id="si-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456"
            style={{ fontSize: 24, letterSpacing: ".3em", textAlign: "center" }}
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} autoFocus />
        </div>
        <button className="btn full" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Sign in"}</button>
        <div className="btns" style={{ justifyContent: "center", marginTop: 10 }}>
          <button type="button" className="btn line sm" disabled={busy} onClick={() => run(async () => { await api.sendCode(phone); setNote("New code sent"); })}>Resend code</button>
          <button type="button" className="btn line sm" onClick={() => { setStep("phone"); setNote(""); }}>Change number</button>
        </div>
        {note && <p className="note center" role="status">{note}</p>}
        {api.mode === "demo" && <p className="note center">Demo: any 6 digits work.</p>}
      </form>
    );
  } else if (step === "pick") {
    const roles = [
      ["staff", "Staff", "Kevin Ellis, Student Ministries Pastor"],
      ["coordinator", "Coordinator", "Sam Carter, HS Guys"],
      ["leader", "Leader", "Marcus Reed, 9th grade guys"],
    ] as const;
    body = (
      <div className="card center">
        <div className="ttl" style={{ fontSize: 18 }}>Welcome!</div>
        <p className="meta">This is the demo with sample data. Pick who you want to be:</p>
        <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
          {roles.map(([k, label, who]) => (
            <button key={k} className="btn line full" style={{ textAlign: "left" }} disabled={busy}
              onClick={() => run(async () => setMe(await api.demoSignInAs!(k)))}>
              <b>{label}</b> <span className="meta">· {who}</span>
            </button>
          ))}
        </div>
      </div>
    );
  } else if (step === "not-invited") {
    body = (
      <div className="card center">
        <div className="ttl" style={{ fontSize: 18 }}>You're not on a team yet</div>
        <p className="meta">{formatPhone(phone)} hasn't been invited. Ask your team's admin or coordinator to invite this number, then sign in again.</p>
        <div className="btns" style={{ justifyContent: "center", marginTop: 10 }}>
          <button className="btn line sm" onClick={() => { api.signOut(); setStep("phone"); }}>Use another number</button>
          <button className="btn ghost sm" onClick={() => setStep("new-church")}>Start a new team</button>
        </div>
      </div>
    );
  } else {
    body = (
      <form onSubmit={(e) => { e.preventDefault(); run(async () => setMe(await api.createChurch(church))); }}>
        <p className="sub center">Set up {APP_NAME} for your team. You'll be its admin and can invite everyone else.</p>
        <div className="field"><label htmlFor="nc-type">What kind of team?</label>
          <select id="nc-type" value={church.type} onChange={(e) => setChurch({ ...church, type: e.target.value as OrgType })}>
            {ORG_TYPES.map((t) => <option key={t} value={t}>{WORDS[t].typeLabel}</option>)}
          </select></div>
        <div className="field"><label htmlFor="nc-church">Name of your {w.org}</label>
          <input id="nc-church" required value={church.church} onChange={(e) => setChurch({ ...church, church: e.target.value })} placeholder={w.orgExample} /></div>
        <div className="field"><label htmlFor="nc-min">{w.program}</label>
          <input id="nc-min" required value={church.ministry} onChange={(e) => setChurch({ ...church, ministry: e.target.value })} placeholder={w.programExample} /></div>
        <div className="field"><label htmlFor="nc-name">Your name</label>
          <input id="nc-name" required value={church.name} onChange={(e) => setChurch({ ...church, name: e.target.value })} /></div>
        <button className="btn full" disabled={busy}>{busy ? "Setting up…" : "Create my team"}</button>
      </form>
    );
  }

  return (
    <main style={{ paddingBottom: 40 }}>
      <div className="center" style={{ padding: "40px 0 20px" }}>
        <img src="./icon.svg" alt="" width={72} height={72} style={{ borderRadius: 20, margin: "0 auto 14px", display: "block" }} />
        <h1>{APP_NAME}</h1>
        <p className="sub">{TAGLINE}</p>
      </div>
      <ErrorNote error={err} />
      {body}
    </main>
  );
}
