// Supabase Edge Function: sends texts to students and parents through Twilio.
//   action "send"     – staff send or schedule a group text, or text one person back
//   action "dispatch" – the every-minute timer sends scheduled texts that are due
// Secrets: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, CRON_SECRET (see README).
// Deploy with --no-verify-jwt: this function checks who is calling itself.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { digits, groupTextBody, limitMessage, outOfQuietHours, segments, textsLeft, twilioSend, webhookUrl } from "../_shared/texting.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const input = await req.json().catch(() => ({}));

  try {
    if (input.action === "dispatch") {
      const secret = Deno.env.get("CRON_SECRET");
      if (!secret || req.headers.get("x-cron-secret") !== secret) return json({ error: "Not allowed" }, 401);
      return json(await dispatchDue(admin()));
    }
    if (input.action === "send") return await send(req, input);
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : "Something went wrong" }, 500);
  }
});

async function send(req: Request, input: Record<string, unknown>) {
  const auth = req.headers.get("Authorization") ?? "";
  // A client acting as the signed-in person, so the database's privacy rules apply to them.
  const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false },
  });
  const { data: u } = await user.auth.getUser(auth.replace(/^Bearer /i, ""));
  if (!u?.user) return json({ error: "Please sign in again." }, 401);

  const churchId = String(input.churchId ?? "");
  const body = String(input.body ?? "").trim();
  const lists = Array.isArray(input.lists) ? input.lists.map(String) : [];
  const toPhone = input.toPhone ? digits(String(input.toPhone)) : null;
  if (!body) return json({ error: "Write a message first." }, 400);
  if (!toPhone && !lists.length) return json({ error: "Pick who it goes to." }, 400);

  const db = admin();
  const { data: church } = await db.from("churches").select("id, name, sms_number, timezone, features").eq("id", churchId).single();
  if (!church) return json({ error: "Church not found." }, 404);
  if (church.features?.texts === false) return json({ error: "Group texts are turned off in Settings." }, 409);
  if (!church.sms_number) return json({ error: "Texting isn't set up yet. Add your church's Twilio number first (see the setup steps)." }, 409);

  // One-to-one: never text someone who said STOP; otherwise they need permission or to have texted us first.
  if (toPhone) {
    const { data: consent } = await db.from("sms_consent").select("opted_in").eq("church_id", churchId).eq("phone", toPhone).maybeSingle();
    if (consent && !consent.opted_in) return json({ error: "This number texted STOP, so it can't get texts until they text START." }, 409);
    if (!consent) {
      const { count } = await db.from("sms_inbound").select("id", { count: "exact", head: true }).eq("church_id", churchId).eq("from_phone", toPhone);
      if (!count) return json({ error: "This number hasn't given permission for texts yet." }, 409);
    }
  }

  // Group texts wait for 8 AM if it's late. One-to-one replies go right away.
  const asked = input.sendAt ? new Date(String(input.sendAt)) : new Date();
  if (isNaN(asked.getTime())) return json({ error: "That send time isn't valid." }, 400);
  const sendAt = toPhone ? asked : outOfQuietHours(asked, church.timezone);

  // Monthly text allowance: check before anything is saved.
  let need = segments(body);
  if (!toPhone) {
    const { data: aud, error: audErr } = await db.rpc("sms_audience", { c: churchId, pick: lists });
    if (audErr) throw audErr;
    need = (aud ?? []).filter((a: { ok: boolean }) => a.ok).length * segments(groupTextBody(church.name, body));
  }
  const left = await textsLeft(db, churchId);
  if (need > left) return json({ error: limitMessage(need, left) }, 402);

  const { data: me } = await user.rpc("my_member_id", { c: churchId });
  // Insert as the signed-in person: only staff pass the privacy rules.
  const { data: msg, error } = await user.from("sms_messages").insert({
    church_id: churchId, body, lists: toPhone ? [] : lists, to_phone: toPhone, send_at: sendAt.toISOString(), sent_by: me,
  }).select().single();
  if (error || !msg) return json({ error: "Only staff can send texts." }, 403);
  await db.from("sms_messages").update({ texts: need }).eq("id", msg.id); // holds its place in this month's allowance

  let result = { recipients: 0, failed: 0 };
  if (sendAt.getTime() <= Date.now() + 30_000) result = await dispatch(db, msg.id);
  return json({ id: msg.id, sendAt: sendAt.toISOString(), delayed: sendAt.getTime() !== asked.getTime(), ...result });
}

/** Send every scheduled text that is due. */
async function dispatchDue(db: SupabaseClient) {
  const { data } = await db.from("sms_messages").select("id").eq("status", "scheduled").lte("send_at", new Date().toISOString()).limit(20);
  const out = [];
  for (const m of data ?? []) out.push({ id: m.id, ...(await dispatch(db, m.id)) });
  return { sent: out };
}

/** Send one message to everyone it's for. Safe to call twice: only one call claims it. */
async function dispatch(db: SupabaseClient, id: string) {
  const { data: msg } = await db.from("sms_messages").update({ status: "sending" }).eq("id", id).eq("status", "scheduled").select().maybeSingle();
  if (!msg) return { recipients: 0, failed: 0 };
  const { data: church } = await db.from("churches").select("name, sms_number").eq("id", msg.church_id).single();

  let phones: string[];
  let text: string;
  if (msg.to_phone) {
    phones = [msg.to_phone];
    text = msg.body;
  } else {
    const { data: aud, error } = await db.rpc("sms_audience", { c: msg.church_id, pick: msg.lists });
    if (error) throw error;
    phones = (aud ?? []).filter((a: { ok: boolean }) => a.ok).map((a: { phone: string }) => a.phone);
    text = groupTextBody(church!.name, msg.body);
  }

  // Checked again at send time, so nothing (a scheduled text, a direct insert) can go past the allowance.
  const need = phones.length * segments(text);
  const left = await textsLeft(db, msg.church_id, id);
  if (need > left) {
    await db.from("sms_messages").update({ status: "failed", texts: 0, error: limitMessage(need, left) }).eq("id", id);
    if (msg.to_phone) throw new Error(limitMessage(need, left));
    return { recipients: 0, failed: phones.length };
  }
  await db.from("sms_messages").update({ texts: need }).eq("id", id);

  let failed = 0;
  let lastError = "";
  const callback = webhookUrl();
  for (let i = 0; i < phones.length; i += 10) {
    await Promise.all(phones.slice(i, i + 10).map(async (phone) => {
      try {
        const r = await twilioSend(phone, church!.sms_number, text, callback);
        await db.from("sms_deliveries").insert({ message_id: id, church_id: msg.church_id, phone, twilio_sid: r.sid, status: r.status });
      } catch (e) {
        failed++;
        lastError = e instanceof Error ? e.message : String(e);
        const code = (e as { code?: string }).code ?? "";
        await db.from("sms_deliveries").insert({ message_id: id, church_id: msg.church_id, phone, status: "failed", error_code: code });
        if (code === "21610") { // Twilio: this number replied STOP
          await db.from("sms_consent").upsert({ church_id: msg.church_id, phone, opted_in: false, source: "reply" });
        }
      }
    }));
  }
  const allFailed = phones.length > 0 && failed === phones.length;
  await db.from("sms_messages").update({ status: allFailed ? "failed" : "sent", recipients: phones.length, error: allFailed ? lastError : "" }).eq("id", id);
  if (msg.to_phone && allFailed) throw new Error(lastError);
  return { recipients: phones.length, failed };
}
