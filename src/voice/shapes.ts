// What the AI returns for each kind of voice input, and a plain fallback when AI is unavailable.
import type { Urgency } from "../data";

export interface ProblemOut { title: string; what: string; who: string; help: string; urgency: Urgency }
export interface CheckinOut { topic: string; summary: string; follow_up: string }
export interface TextOut { text: string }

const s = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

export function fallbackProblem(text: string): ProblemOut {
  const first = (text.split(/[.!?]/)[0] || text).trim().slice(0, 60);
  return { title: first, what: text, who: "", help: "", urgency: "Normal" };
}

export function cleanProblem(o: Record<string, unknown> | null, text: string): ProblemOut {
  const fb = fallbackProblem(text);
  if (!o) return fb;
  const urgency = (["Normal", "Soon", "Urgent"] as const).find((u) => u === o.urgency) ?? "Normal";
  return { title: s(o.title) || fb.title, what: s(o.what) || text, who: s(o.who), help: s(o.help), urgency };
}

export function cleanCheckin(o: Record<string, unknown> | null, text: string): CheckinOut {
  if (!o) return { topic: "Check-in", summary: text, follow_up: "" };
  return { topic: s(o.topic) || "Check-in", summary: s(o.summary) || text, follow_up: s(o.follow_up) };
}

export function cleanText(o: Record<string, unknown> | null, text: string): TextOut {
  return { text: (o && s(o.text)) || text };
}
