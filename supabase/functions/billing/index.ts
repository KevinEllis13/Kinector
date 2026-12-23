// Supabase Edge Function: paying for Kinector with Stripe.
//   action "checkout" – the main admin picks a plan: returns a Stripe Checkout page to pay on
//   action "portal"   – the main admin manages billing (card, cancel, receipts) on Stripe's page
//   action "cancel"   – the main admin is deleting the team: cancel its subscription right away
//   Stripe webhook    – Stripe calls this when a payment goes through or a subscription changes;
//                       the team's plan is set to match (canceled = back to Free).
// Secrets to set in Supabase (Edge Functions > Secrets): STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.
// "Verify JWT" must be OFF for this function, so Stripe can reach it.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@17.7.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

// Prices in dollars a month. Keep in step with PLANS in src/lib/plans.ts.
const MONTHLY: Record<string, number> = { starter: 59, team: 119, growth: 199, church: 349 };
const NAMES: Record<string, string> = { starter: "Starter", team: "Team", growth: "Growth", church: "Church" };
const PER_PERSON = 12; // businesses can pay per person (gets Church)
const FOUNDING_OFF = 0.5;
const SITE = Deno.env.get("SITE_URL") ?? "https://kinector.netlify.app";

function stripe(): Stripe {
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  if (!key) throw new Error("Billing isn't set up yet: add STRIPE_SECRET_KEY in Supabase (Edge Functions > Secrets).");
  return new Stripe(key, { httpClient: Stripe.createFetchHttpClient() });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const db = admin();
  try {
    const signature = req.headers.get("stripe-signature");
    if (signature) return await webhook(db, await req.text(), signature);

    const input = await req.json().catch(() => ({}));
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /i, "");
    const { data: u } = await db.auth.getUser(token);
    if (!u?.user) return json({ error: "Please sign in again." }, 401);

    // Only a team's main admin pays for it.
    const { data: me } = await db.from("members").select("id, name, church_id, role").eq("user_id", u.user.id).eq("active", true).eq("role", "admin").match(input.church ? { church_id: String(input.church) } : {}).limit(1).maybeSingle();
    if (!me) return json({ error: "Only the main admin can change the plan." }, 403);
    const { data: church, error } = await db.from("churches")
      .select("id, name, org_type, founding, status, stripe_customer, stripe_subscription").eq("id", me.church_id).single();
    if (error) throw new Error(`Billing isn't set up in the database yet (run update-5.sql): ${error.message}`);
    const back = `${SITE}/#/plans`;

    if (input.action === "portal") {
      if (!church.stripe_customer) return json({ error: "There's no billing to manage yet. Pick a plan first." }, 400);
      const s = await stripe().billingPortal.sessions.create({ customer: church.stripe_customer, return_url: back });
      return json({ url: s.url });
    }

    // The team is about to be deleted with its admin's account: stop charging now.
    if (input.action === "cancel") {
      if (church.stripe_subscription) await stripe().subscriptions.cancel(church.stripe_subscription);
      const { error: e } = await db.from("churches").update({ stripe_subscription: null, billing_status: "canceled", plan: "free" }).eq("id", church.id);
      if (e) throw e;
      return json({ ok: true });
    }

    if (input.action === "checkout") {
      if (church.status && church.status !== "approved") return json({ error: "Your team is waiting for approval. You can pick a plan once it's approved." }, 400);
      if (church.stripe_subscription) return json({ error: "You already have a paid plan. Use Manage billing to change it." }, 400);
      const plan = String(input.plan ?? "");
      const yearly = input.period === "year";
      const perPerson = input.perPerson === true && church.org_type === "business";
      if (!perPerson && !MONTHLY[plan]) return json({ error: "Pick Starter, Team, Growth or Church. For Enterprise, contact us." }, 400);

      const monthly = perPerson ? PER_PERSON : MONTHLY[plan];
      const each = (yearly ? monthly * 10 : monthly) * (church.founding ? 1 - FOUNDING_OFF : 1);
      let quantity = 1;
      if (perPerson) {
        const { count } = await db.from("members").select("id", { count: "exact", head: true }).eq("church_id", church.id).eq("active", true);
        quantity = Math.max(1, count ?? 1);
      }
      const finalPlan = perPerson ? "church" : plan;

      const s = stripe();
      let customer = church.stripe_customer as string | null;
      if (!customer) {
        const c = await s.customers.create({ name: church.name, metadata: { church_id: church.id, admin: me.name } });
        customer = c.id;
        await db.from("churches").update({ stripe_customer: customer }).eq("id", church.id);
      }
      const label = perPerson ? "Kinector per person" : `Kinector ${NAMES[plan]}`;
      const session = await s.checkout.sessions.create({
        mode: "subscription",
        customer,
        client_reference_id: church.id,
        line_items: [{
          quantity,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(each * 100),
            recurring: { interval: yearly ? "year" : "month" },
            product_data: { name: church.founding ? `${label} (founding team, half off)` : label },
          },
        }],
        subscription_data: { metadata: { church_id: church.id, plan: finalPlan } },
        metadata: { church_id: church.id, plan: finalPlan },
        allow_promotion_codes: true,
        success_url: `${back}?paid=1`,
        cancel_url: back,
      });
      return json({ url: session.url });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : "Something went wrong" }, 500);
  }
});

/** Stripe tells us about payments and subscription changes. Only signed messages count. */
async function webhook(db: SupabaseClient, body: string, signature: string) {
  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!secret) return json({ error: "Add STRIPE_WEBHOOK_SECRET in Supabase." }, 500);
  const s = stripe();
  let event: Stripe.Event;
  try {
    event = await s.webhooks.constructEventAsync(body, signature, secret, undefined, Stripe.createSubtleCryptoProvider());
  } catch (_) {
    return json({ error: "Bad signature" }, 400);
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.subscription) await apply(db, await s.subscriptions.retrieve(String(session.subscription)));
  } else if (event.type.startsWith("customer.subscription.")) {
    await apply(db, event.data.object as Stripe.Subscription);
  }
  return json({ received: true });
}

/** Make the team's plan match its Stripe subscription. */
async function apply(db: SupabaseClient, sub: Stripe.Subscription) {
  const churchId = sub.metadata?.church_id;
  if (!churchId) return;
  const item = sub.items?.data?.[0];
  // deno-lint-ignore no-explicit-any
  const end = (sub as any).current_period_end ?? (item as any)?.current_period_end;
  const ended = ["canceled", "unpaid", "incomplete_expired"].includes(sub.status);
  const paying = ["active", "trialing"].includes(sub.status);
  const update: Record<string, unknown> = {
    billing_status: ended ? "canceled" : paying ? "active" : sub.status === "past_due" ? "past_due" : "none",
    billing_period: item?.price?.recurring?.interval ?? null,
    paid_until: end ? new Date(end * 1000).toISOString() : null,
    stripe_subscription: ended ? null : sub.id,
  };
  if (ended) update.plan = "free";
  else if (paying && ["starter", "team", "growth", "church", "enterprise"].includes(sub.metadata?.plan ?? "")) update.plan = sub.metadata.plan;
  const { error } = await db.from("churches").update(update).eq("id", churchId);
  if (error) throw error;
}
