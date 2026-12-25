// Supabase Edge Function: phone notifications (web push).
//   action "key"    – the public key phones subscribe with (made the first time it's asked for)
//   action "notify" – someone just added a problem, reply, chat message, task or pack: tell the right people
//   action "test"   – send "Notifications are on" to your own phones
//   action "request" – the website's early-access form: save it and tell Kinector's owners (no sign-in)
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
const KINDS = ["report", "problem", "reply", "chat", "task", "pack", "help", "help_reply"];
const field = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const input = await req.json().catch(() => ({}));
  const db = admin();
  try {
    if (input.action === "key") return json({ publicKey: (await keys(db)).public_key });
    if (input.action === "request") return json(await saveRequest(db, input));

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
      const { data, error } = kind === "report"
        ? await db.rpc("report_push_targets", { item, caller: u.user.id })
        : await db.rpc(kind.startsWith("help") ? "help_push_targets" : "push_targets", { kind, item, caller: u.user.id });
      if (error) throw error;
      const targets = kind === "chat" ? await withoutBlockers(db, data ?? [], u.user.id) : data;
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

type Target = { member_id: string; title: string; body: string; url: string };

/** People who blocked the sender don't get their chat notifications. */
async function withoutBlockers(db: SupabaseClient, targets: Target[], sender: string): Promise<Target[]> {
  if (!targets.length) return targets;
  const { data: me } = await db.from("members").select("id").eq("user_id", sender);
  const { data: blocks } = await db.from("member_blocks").select("member_id").in("blocked_member_id", (me ?? []).map((m) => m.id));
  const blockers = new Set((blocks ?? []).map((b) => b.member_id));
  return targets.filter((t) => !blockers.has(t.member_id));
}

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
  const web = subs.some((s) => !s.endpoint.startsWith("apns:"));
  const private_jwk = web ? (await keys(db)).private_jwk : null;
  const contact = Deno.env.get("PUSH_CONTACT") ?? "https://kinector.netlify.app";
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      if (s.endpoint.startsWith("apns:")) {
        const result = await sendApple(s.endpoint.slice(5), payload);
        if (result === "gone") await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
        else if (result === "sent") sent++;
        return;
      }
      const { endpoint, headers, body } = await buildPushHTTPRequest({
        privateJWK: private_jwk!,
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

// ---- iPhone app notifications (Apple's push service) ----
// Secrets, from the key made at developer.apple.com > Keys: APNS_KEY (the whole .p8 file), APNS_KEY_ID, APNS_TEAM_ID.
const APP_ID = "com.kinector.app";
const b64url = (b: Uint8Array | string) =>
  btoa(typeof b === "string" ? b : String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

let appleToken: { jwt: string; at: number } | null = null;
/** Apple wants a signed pass that is reused for 20 to 60 minutes. */
async function applePass(): Promise<string | null> {
  const pem = Deno.env.get("APNS_KEY"), kid = Deno.env.get("APNS_KEY_ID"), iss = Deno.env.get("APNS_TEAM_ID");
  if (!pem || !kid || !iss) return null;
  if (appleToken && Date.now() - appleToken.at < 40 * 60_000) return appleToken.jwt;
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\\n|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = `${b64url(JSON.stringify({ alg: "ES256", kid }))}.${b64url(JSON.stringify({ iss, iat: Math.floor(Date.now() / 1000) }))}`;
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(head));
  appleToken = { jwt: `${head}.${b64url(new Uint8Array(sig))}`, at: Date.now() };
  return appleToken.jwt;
}

async function sendApple(token: string, payload: Record<string, string>): Promise<"sent" | "gone" | "failed"> {
  const pass = await applePass();
  if (!pass) {
    console.error("iPhone notifications need APNS_KEY, APNS_KEY_ID and APNS_TEAM_ID in Supabase secrets");
    return "failed";
  }
  const res = await fetch(`https://api.push.apple.com/3/device/${token}`, {
    method: "POST",
    headers: {
      authorization: `bearer ${pass}`, "apns-topic": APP_ID, "apns-push-type": "alert", "apns-priority": "10",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + 24 * 3600),
      ...(payload.tag ? { "apns-collapse-id": payload.tag.slice(0, 64) } : {}),
    },
    body: JSON.stringify({ aps: { alert: { title: payload.title, body: payload.body }, sound: "default" }, url: payload.url }),
  });
  if (res.ok) return "sent";
  const { reason } = await res.json().catch(() => ({ reason: "" }));
  if (res.status === 410 || reason === "BadDeviceToken" || reason === "Unregistered") return "gone";
  console.error("Apple push failed", res.status, reason);
  return "failed";
}

/** An early-access request from the website: save it, then tell the owners on their phones. */
// deno-lint-ignore no-explicit-any
async function saveRequest(db: SupabaseClient, input: any) {
  if (field(input["company-website"], 10)) return { ok: true }; // the hidden spam trap was filled in
  const row = {
    name: field(input.name, 120), team: field(input.team, 160), team_type: field(input.type, 60), size: field(input.size, 40),
    email: field(input.email, 200), phone: field(input.phone, 40), notes: field(input.notes, 2000),
  };
  if (!row.name || !row.team || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email)) throw new Error("Please fill in your name, team and email.");
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db.from("access_requests").select("id", { count: "exact", head: true }).gte("created_at", since);
  const { error } = await db.from("access_requests").insert(row);
  if (error) throw new Error(`Couldn't save the request: ${error.message}`);
  if ((count ?? 0) < 20) { // a flood of requests stops buzzing phones (they're still saved)
    const { data: owners } = await db.rpc("owner_member_ids");
    const ids = (owners ?? []).map((o: unknown) => (typeof o === "string" ? o : (o as Record<string, string>).owner_member_ids));
    await sendTo(db, ids, { title: row.team_type === "Support" ? "Support question from the website" : "New early-access request", body: `${row.name} · ${row.team}${row.size ? ` (${row.size})` : ""}`, url: "#/owner/requests" });
  }
  return { ok: true };
}
