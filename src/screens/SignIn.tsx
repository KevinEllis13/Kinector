import { useState } from "react";
import { api } from "../data";
import { useAuth } from "../auth/AuthProvider";
import { formatPhone, isEmail } from "../lib/format";
import type { OrgType } from "../data";
import { APP_NAME, ORG_TYPES, TAGLINE, WORDS, wordsFor } from "../lib/words";
import { isNativeApp, sitePage } from "../lib/native";
import { ErrorNote } from "../components/bits";

type Step = "phone" | "code" | "pick" | "not-invited" | "new-church";

export function SignIn() {
  const { setMe } = useAuth();
  const [step, setStep] = useState<Step>("phone");
  const [by, setBy] = useState<"phone" | "email">("email") // text codes only reach test numbers until Twilio is live;
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const to = by === "email" ? email.trim() : phone;
  const shown = by === "email" ? email.trim() : formatPhone(phone);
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
    if (by === "email" && !isEmail(email)) throw new Error("Enter your email address.");
    await api.sendCode(to);
    setCode("");
    setStep("code");
  });

  const verify = () => run(async () => {
    const r = await api.verifyCode(to, code);
    if (r.kind === "ok") setMe(r.me);
    else if (r.kind === "pick-role") setStep("pick");
    else setStep("not-invited");
  });

  let body;
  if (step === "phone") {
    body = (
      <form onSubmit={(e) => { e.preventDefault(); sendCode(); }}>
        <div className="seg" aria-label="Sign in with" style={{ justifyContent: "center", marginBottom: 12 }}>
          <button type="button" aria-pressed={by === "email"} onClick={() => { setBy("email"); setErr(null); }}>Email</button>
          <button type="button" aria-pressed={by === "phone"} onClick={() => { setBy("phone"); setErr(null); }}>Phone</button>
        </div>
        {by === "phone" ? (
          <div className="field">
            <label htmlFor="si-phone">Your mobile number</label>
            <input id="si-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(555) 340-1193"
              value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} />
          </div>
        ) : (
          <div className="field">
            <label htmlFor="si-email">Your email</label>
            <input id="si-email" type="email" inputMode="email" autoComplete="email" placeholder="you@yourchurch.org"
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        )}
        <button className="btn full" disabled={busy}>{busy ? "Sending…" : by === "email" ? "Email me a code" : "Text me a code"}</button>
        <p className="note center">Sign in with the {by === "phone" ? "number" : "email"} your team invited, or start a new team.{by === "phone" ? " Message and data rates may apply." : ""}</p>
        {!isNativeApp && <p className="note center"><a href="/welcome/">New to Kinector? See what it does and get early access</a></p>}
        <p className="note center">By continuing you agree to the <a href={sitePage("terms")} target="_blank" rel="noreferrer">Terms</a> and <a href={sitePage("privacy")} target="_blank" rel="noreferrer">Privacy Policy</a>. Bullying and offensive posts aren't allowed.</p>
      </form>
    );
  } else if (step === "code") {
    body = (
      <form onSubmit={(e) => { e.preventDefault(); verify(); }}>
        <p className="sub center">We {by === "email" ? "emailed" : "texted"} a code to <b>{shown}</b>.{by === "email" ? " Check your spam folder if you don't see it." : ""}</p>
        <div className="field">
          <label htmlFor="si-code">Code</label>
          <input id="si-code" inputMode="numeric" autoComplete="one-time-code" maxLength={10} placeholder="123456"
            style={{ fontSize: 24, letterSpacing: ".3em", textAlign: "center" }}
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} autoFocus />
        </div>
        <button className="btn full" disabled={busy || code.length < 6}>{busy ? "Checking…" : "Sign in"}</button>
        <div className="btns" style={{ justifyContent: "center", marginTop: 10 }}>
          <button type="button" className="btn line sm" disabled={busy} onClick={() => run(async () => { await api.sendCode(to); setNote("New code sent"); })}>Resend code</button>
          <button type="button" className="btn line sm" onClick={() => { setStep("phone"); setNote(""); }}>{by === "email" ? "Change email" : "Change number"}</button>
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
        <p className="meta">{shown} hasn't been invited. Ask your team's admin or coordinator to invite this {by === "email" ? "email" : "number"}, then sign in again.</p>
        <div className="btns" style={{ justifyContent: "center", marginTop: 10 }}>
          <button className="btn line sm" onClick={() => { api.signOut(); setStep("phone"); }}>Use another {by === "email" ? "email" : "number"}</button>
          <button className="btn ghost sm" onClick={() => setStep("new-church")}>Start a new team</button>
        </div>
        <button className="link" style={{ marginTop: 10 }} disabled={busy}
          onClick={() => run(async () => { await api.deleteAccount([]); setStep("phone"); setNote(""); })}>Delete this sign-in instead</button>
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
