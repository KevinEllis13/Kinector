// Plans (main admin): what each plan costs and includes, and which one this team is on.
// Paying happens on Stripe's own secure pages; Stripe tells the server, which sets the plan.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../data";
import { ErrorNote } from "../components/bits";
import { useToast } from "../components/Toast";
import { useMe } from "../auth/AuthProvider";
import { useMembers, useTextUsage } from "../data/hooks";
import { FOUNDING_OFF, PER_PERSON, PLANS, money, planOf, seats, usesPerPerson, yearly } from "../lib/plans";

export function Plans() {
  const me = useMe();
  const { data: members } = useMembers();
  const { data: texts } = useTextUsage();
  const [byYear, setByYear] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const toast = useToast();
  const paid = location.hash.includes("paid=1");
  useEffect(() => {
    if (paid) toast("Thanks! Your plan updates in a minute. Pull down or reopen the app to see it.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paid]);

  async function go(key: string, open: () => Promise<string>) {
    setBusy(key);
    setError(null);
    try {
      window.location.href = await open();
    } catch (e) {
      setError(e);
      setBusy(null);
    }
  }
  if (me.member.role !== "admin") return <p className="empty">Only the main admin can see plans.</p>;

  const current = planOf(me.church.plan);
  const founding = !!me.church.founding;
  const use = seats(current, members?.length ?? 0);
  const price = (monthly: number) => (founding ? monthly * (1 - FOUNDING_OFF) : monthly);
  const billing = me.church.billing;
  const subscribed = billing?.status === "active" || billing?.status === "past_due";
  const period = byYear ? "year" : "month";

  return (
    <>
      <h1>Plans</h1>
      <p className="sub">Every plan has the same easy app. Bigger plans fit more people and add tools.</p>

      <div className="card">
        <div className="meta">Your plan</div>
        <div className="ttl" style={{ fontSize: 20 }}>{current.name}{founding && <span className="badge" style={{ marginLeft: 8, background: "var(--priSoft)", color: "var(--priText)", fontSize: 12 }}>Founding team · half off</span>}</div>
        <div className="meta" style={{ color: use.over ? "var(--red)" : undefined }}>
          {use.label}{use.over ? ". You're over this plan's limit." : use.near ? ". Almost full." : ""}
        </div>
        {texts && (
          <div className="meta">
            {texts.allowance ? `${texts.used.toLocaleString()} of ${texts.allowance.toLocaleString()} group texts used this month` : "Group texts come with Growth and Unlimited"}
          </div>
        )}
        {billing?.status === "past_due" && <div className="meta" style={{ color: "var(--red)" }}>Your last payment didn't go through. Update your card in Manage billing.</div>}
        {subscribed && billing?.paidUntil && <div className="meta">Renews {new Date(billing.paidUntil).toLocaleDateString()} · billed {billing.period === "year" ? "yearly" : "monthly"}</div>}
        {billing?.customer && (
          <button className="btn line sm" style={{ marginTop: 10 }} disabled={!!busy} onClick={() => go("portal", api.billingPortal)}>
            {busy === "portal" ? "Opening…" : "Manage billing"}
          </button>
        )}
      </div>
      <ErrorNote error={error} />

      <div className="seg" role="group" aria-label="Billing period">
        <button aria-pressed={!byYear} onClick={() => setByYear(false)}>Monthly</button>
        <button aria-pressed={byYear} onClick={() => setByYear(true)}>Yearly · 2 months free</button>
      </div>

      {PLANS.map((p) => {
        const here = p.key === current.key;
        const amount = byYear ? price(yearly(p)) : price(p.monthly);
        return (
          <div key={p.key} className="card" style={here ? { borderColor: "var(--pri)", borderWidth: 2 } : undefined} aria-current={here ? "true" : undefined}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
              <div className="ttl" style={{ fontSize: 18 }}>{p.name}</div>
              <div style={{ fontWeight: 800, fontSize: 20 }}>
                {p.custom ? "Custom" : p.monthly === 0 ? "Free" : <>{money(amount)}<span className="note">/{byYear ? "year" : "month"}</span></>}
              </div>
            </div>
            {founding && p.monthly > 0 && <div className="note" style={{ textDecoration: "line-through" }}>{money(byYear ? yearly(p) : p.monthly)}</div>}
            <div className="meta">{p.pitch} · {p.people == null ? "Unlimited people" : `Up to ${p.people} people`}</div>
            <ul style={{ margin: "8px 0 0", paddingLeft: 20, fontSize: 15 }}>
              {p.includes.map((i) => <li key={i}>{i}</li>)}
            </ul>
            {here && <div className="note" style={{ marginTop: 8, fontWeight: 700 }}>Your current plan</div>}
            {!here && p.monthly > 0 && !subscribed && (
              <button className="btn full" style={{ marginTop: 10 }} disabled={!!busy}
                onClick={() => go(p.key, () => api.startCheckout({ plan: p.key, period }))}>
                {busy === p.key ? "Opening checkout…" : `Choose ${p.name}`}
              </button>
            )}
            {!here && p.custom && (
              <Link className="btn ghost full" style={{ marginTop: 10, display: "block", textAlign: "center", textDecoration: "none" }} to="/help">Contact us</Link>
            )}
            {!here && subscribed && !p.custom && (
              <div className="note" style={{ marginTop: 8 }}>To switch, use Manage billing.</div>
            )}
          </div>
        );
      })}

      {usesPerPerson(me.church.type) && (
        <div className="card">
          <div className="ttl">Pay per person instead</div>
          <div className="meta">{money(PER_PERSON)} per person each month, with everything in Unlimited. Good for companies that add and remove people often.</div>
          {!subscribed && (
            <button className="btn ghost full" style={{ marginTop: 10 }} disabled={!!busy}
              onClick={() => go("per", () => api.startCheckout({ plan: "church", period, perPerson: true }))}>
              {busy === "per" ? "Opening checkout…" : "Pay per person"}
            </button>
          )}
        </div>
      )}

      <div className="card">
        <div className="ttl">Founding teams get half off</div>
        <div className="meta">The first teams to join keep 50% off for as long as they stay.</div>
      </div>
      <p className="note">Payments are handled by Stripe. Kinector never sees your card number. Cancel any time in Manage billing; you go back to Free at the end of what you paid for.</p>
    </>
  );
}
