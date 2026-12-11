// Shared helpers for texting: Twilio calls, signatures, quiet hours, keywords.

export const digits = (s: string) => (s ?? "").replace(/\D/g, "");

/** Send one text through Twilio. Returns the message sid, or throws with Twilio's reason. */
export async function twilioSend(to: string, from: string, body: string, statusCallback: string): Promise<{ sid: string; status: string }> {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  if (!sid || !token) throw new Error("Texting isn't set up yet (missing Twilio keys).");
  const form = new URLSearchParams({ To: "+" + to, From: "+" + from, Body: body, StatusCallback: statusCallback });
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(`${sid}:${token}`), "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message ?? `Twilio error ${res.status}`), { code: String(data.code ?? res.status) });
  return { sid: data.sid, status: data.status ?? "queued" };
}

/** Twilio signs each webhook: HMAC-SHA1 of the URL plus the sorted form fields. */
export async function twilioSignatureOk(url: string, params: Record<string, string>, signature: string | null): Promise<boolean> {
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  if (!token || !signature) return false;
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(token), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
  const expected = btoa(String.fromCharCode(...mac));
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

/** The webhook address Twilio calls (must match exactly for the signature check). */
export const webhookUrl = () => Deno.env.get("SMS_WEBHOOK_URL") ?? `${Deno.env.get("SUPABASE_URL")}/functions/v1/sms-webhook`;

// ---- Quiet hours: group texts only go out 8 AM to 8 PM in the church's time zone.
export const QUIET_START = 20;
export const QUIET_END = 8;

function parts(at: Date, tz: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(at).map((x) => [x.type, x.value]),
  );
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, min: +p.minute };
}

/** The instant when it is y-m-d h:00 on the wall clock in tz. */
function wallClock(y: number, m: number, d: number, h: number, tz: string): Date {
  const guess = Date.UTC(y, m - 1, d, h);
  const p = parts(new Date(guess), tz);
  const offset = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - guess;
  return new Date(guess - offset);
}

/** If `at` is during quiet hours, the next 8 AM; otherwise `at` unchanged. */
export function outOfQuietHours(at: Date, tz: string): Date {
  const p = parts(at, tz);
  if (p.h >= QUIET_END && p.h < QUIET_START) return at;
  const day = new Date(Date.UTC(p.y, p.m - 1, p.d + (p.h >= QUIET_START ? 1 : 0)));
  return wallClock(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), QUIET_END, tz);
}

// ---- Carrier keywords. Twilio also enforces these on its side.
const STOP = ["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "OPTOUT", "REVOKE"];
const START = ["START", "YES", "UNSTOP", "OPTIN"];
export function keyword(body: string): "stop" | "start" | null {
  const w = (body ?? "").trim().toUpperCase().replace(/[^A-Z]/g, "");
  return STOP.includes(w) ? "stop" : START.includes(w) ? "start" : null;
}

export const LIST_NAMES: Record<string, string> = {
  hs_students: "High School students", hs_parents: "High School parents",
  ms_students: "Middle School students", ms_parents: "Middle School parents",
};

/** What a group text looks like on someone's phone. */
export const groupTextBody = (church: string, body: string) => `${church}: ${body.trim()} Reply STOP to opt out.`;

/** How many texts one message takes (carriers split long ones). Same rule as src/lib/texting.ts. */
export function segments(text: string): number {
  // deno-lint-ignore no-control-regex
  const plain = /^[\x00-\x7F’‘“”–—]*$/.test(text);
  const one = plain ? 160 : 70;
  const each = plain ? 153 : 67;
  return text.length <= one ? 1 : Math.ceil(text.length / each);
}

/** Texts left this month for a team; the plan's allowance minus what's used or scheduled. */
// deno-lint-ignore no-explicit-any
export async function textsLeft(db: any, churchId: string, skip: string | null = null): Promise<number> {
  const [{ data: used }, { data: allowance }] = await Promise.all([
    db.rpc("texts_used", { c: churchId, skip }),
    db.rpc("text_allowance", { c: churchId }),
  ]);
  return Math.max(0, (allowance ?? 0) - (used ?? 0));
}

export const limitMessage = (need: number, left: number) =>
  `This needs ${need} text${need === 1 ? "" : "s"}, but your plan has ${left} left this month. Texting starts again on the 1st, or a bigger plan includes more.`;
