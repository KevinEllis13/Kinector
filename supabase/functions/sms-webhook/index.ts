// Supabase Edge Function: Twilio calls this when someone texts the church number
// and when a sent text is delivered (or fails). Deploy with --no-verify-jwt;
// every call is checked against Twilio's signature instead.
import { createClient } from "npm:@supabase/supabase-js@2";
import { digits, keyword, twilioSignatureOk, webhookUrl } from "../_shared/texting.ts";

const twiml = (status = 200) => new Response("<Response/>", { status, headers: { "Content-Type": "text/xml" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  const params = Object.fromEntries(new URLSearchParams(await req.text())) as Record<string, string>;
  if (!(await twilioSignatureOk(webhookUrl(), params, req.headers.get("X-Twilio-Signature")))) {
    return new Response("Bad signature", { status: 403 });
  }
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // A delivery report for a text we sent
  if (params.MessageStatus && params.MessageSid && !params.Body) {
    await db.from("sms_deliveries").update({ status: params.MessageStatus, error_code: params.ErrorCode ?? "", updated_at: new Date().toISOString() })
      .eq("twilio_sid", params.MessageSid);
    return twiml();
  }

  // Someone texted the church
  const from = digits(params.From);
  const { data: church } = await db.from("churches").select("id").eq("sms_number", digits(params.To)).maybeSingle();
  if (!church || !from) return twiml();

  await db.from("sms_inbound").upsert(
    { church_id: church.id, from_phone: from, body: (params.Body ?? "").slice(0, 2000), twilio_sid: params.MessageSid },
    { onConflict: "twilio_sid", ignoreDuplicates: true },
  );
  const k = keyword(params.Body ?? "");
  if (k) await db.from("sms_consent").upsert({ church_id: church.id, phone: from, opted_in: k === "start", source: "reply" });
  // Twilio itself sends the STOP / START / HELP confirmations, so we reply with nothing.
  return twiml();
});
