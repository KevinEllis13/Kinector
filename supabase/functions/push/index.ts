// Supabase Edge Function: phone notifications (web push).
//   action "key"    – the public key phones subscribe with (made the first time it's asked for)
//   action "notify" – someone just added a problem, reply, chat message, task or pack: tell the right people
//   action "test"   – send "Notifications are on" to your own phones
// No secrets to set up: the signing keys are made once and kept in the push_keys table.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { buildPushHTTPRequest } from "npm:@pushforge/builder@2.0.5";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const KINDS = ["problem", "reply", "chat", "task", "pack"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const input = await req.json().catch(() => ({}));
  const db = admin();
  try {
    if (input.action === "key") return json({ publicKey: (await keys(db)).public_key });

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /i, "");
    const { data: u } = await db.auth.getUser(token);
    if (!u?.user) return json({ error: "Please sign in again." }, 401);

    if (input.action === "test") {
      const { data: mine } = await db.from("members").select("id").eq("user_id", u.user.id).eq("active", true);
      const sent = await sendTo(db, (mine ?? []).map((m) => m.id), { title: "Kinector", body: "Notifications are on.", url: "#/" });
      return json({ sent });
    }
    if (input.action === "notify") {
      const kind = String(input.kind ?? "");
      const item = String(input.item ?? "");
      if (!KINDS.includes(kind) || !/^[0-9a-f-]{36}$/.test(item)) return json({ error: "Unknown item" }, 400);
      // The database decides who may hear about it, and only if the caller is the one who added it.
      const { data: targets, error } = await db.rpc("push_targets", { kind, item, caller: u.user.id });
      if (error) throw error;
      let sent = 0;
      for (const t of targets ?? []) sent += await sendTo(db, [t.member_id], { title: t.title, body: t.body, url: t.url, tag: `${kind}:${item}` });
      return json({ sent });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : "Something went wrong" }, 500);
  }
});

type Keys = { public_key: string; private_jwk: JsonWebKey };

/** The VAPID signing keys, made once. */
async function keys(db: SupabaseClient): Promise<Keys> {
  const { data, error } = await db.from("push_keys").select("public_key, private_jwk").eq("id", 1).maybeSingle();
  if (error) throw new Error(`Notifications aren't set up in the database yet (run update-3.sql): ${error.message}`);
  if (data) return data as Keys;
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const public_key = btoa(String.fromCharCode(...raw)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const private_jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const { error: saveErr } = await db.from("push_keys").upsert({ id: 1, public_key, private_jwk }, { onConflict: "id", ignoreDuplicates: true });
  if (saveErr) throw new Error(`Couldn't save the notification keys: ${saveErr.message}`);
  const { data: saved, error: readErr } = await db.from("push_keys").select("public_key, private_jwk").eq("id", 1).single();
  if (readErr) throw new Error(`Couldn't read the notification keys: ${readErr.message}`);
  return saved as Keys; // if two calls raced, both use whichever was saved first
}

/** Send one notification to every phone these people turned notifications on for. */
async function sendTo(db: SupabaseClient, memberIds: string[], payload: Record<string, string>): Promise<number> {
  if (!memberIds.length) return 0;
  const { data: subs } = await db.from("push_subscriptions").select("endpoint, p256dh, auth").in("member_id", memberIds);
  if (!subs?.length) return 0;
  const { private_jwk } = await keys(db);
  const contact = Deno.env.get("PUSH_CONTACT") ?? "https://kinector.netlify.app";
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      const { endpoint, headers, body } = await buildPushHTTPRequest({
        privateJWK: private_jwk,
        subscription: { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        message: { payload, adminContact: contact, options: { ttl: 24 * 3600, urgency: "high" } },
      });
      const res = await fetch(endpoint, { method: "POST", headers, body });
      if (res.status === 404 || res.status === 410) await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint); // phone turned them off
      else if (res.ok) sent++;
      else console.error("push failed", res.status, await res.text().catch(() => ""));
    } catch (e) {
      console.error("push error", e);
    }
  }));
  return sent;
}
