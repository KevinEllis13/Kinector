// Shared rules for group texts, used by the screens and by demo mode.
import type { ContactImportRow, SmsList } from "../data/types";
import { normalizePhone } from "./format";

export const SMS_LISTS: SmsList[] = ["hs_students", "hs_parents", "ms_students", "ms_parents"];
export const LIST_NAME: Record<SmsList, string> = {
  hs_students: "High School students",
  hs_parents: "High School parents",
  ms_students: "Middle School students",
  ms_parents: "Middle School parents",
};

/** Middle School = grades 6-8, High School = 9-12; falls back to the group's division. Same rule as the database. */
export function divisionOf(grade: string, groupDivision = ""): "hs" | "ms" | null {
  const n = parseInt(grade.match(/\d+/)?.[0] ?? "", 10);
  if (n >= 6 && n <= 8) return "ms";
  if (n >= 9 && n <= 12) return "hs";
  if (/^middle/i.test(groupDivision)) return "ms";
  if (/^high/i.test(groupDivision)) return "hs";
  return null;
}

/** Exactly what a group text looks like on someone's phone. Matches the server. */
export const groupTextBody = (church: string, body: string) => `${church}: ${body.trim() || "Your message"} Reply STOP to opt out.`;

/** How many texts a message costs per person (160 characters, or 153 each when split). */
export function segments(text: string): number {
  // eslint-disable-next-line no-control-regex
  const plain = /^[\x00-\x7F’‘“”–—]*$/.test(text);
  const one = plain ? 160 : 70;
  const each = plain ? 153 : 67;
  return text.length <= one ? 1 : Math.ceil(text.length / each);
}

/** Group texts go out 8 AM to 8 PM. */
export const inQuietHours = (d: Date) => d.getHours() < 8 || d.getHours() >= 20;

/** The next time texts can go out: now, or 8 AM. */
export function nextSendTime(d: Date): Date {
  if (!inQuietHours(d)) return d;
  const t = new Date(d);
  if (d.getHours() >= 20) t.setDate(t.getDate() + 1);
  t.setHours(8, 0, 0, 0);
  return t;
}

const PHONE = /^\+?[\d\s().-]{10,}$/;
const GRADE = /^(\d{1,2})(st|nd|rd|th)?$/i;

/**
 * Reads rows pasted from a spreadsheet or sign-up form export.
 * Expected columns: student name, grade, student phone, parent name, parent phone
 * (tabs or commas). A header row is skipped. Blank cells are fine.
 */
export function parseContacts(text: string): { rows: ContactImportRow[]; skipped: string[] } {
  const rows: ContactImportRow[] = [];
  const skipped: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells = (line.includes("\t") ? line.split("\t") : splitCsv(line)).map((c) => c.trim());
    const [name = "", grade = "", sp = "", parentName = "", pp = ""] = cells;
    if (/^(student|name)/i.test(name) && !PHONE.test(sp)) continue; // header
    const g = grade.match(GRADE)?.[1] ?? grade;
    const ok = (p: string) => !p || (PHONE.test(p) && normalizePhone(p).length >= 11);
    if (!name || !ok(sp) || !ok(pp)) {
      skipped.push(line.trim());
      continue;
    }
    rows.push({ name, grade: g, studentPhone: sp ? normalizePhone(sp) : "", parentName, parentPhone: pp ? normalizePhone(pp) : "" });
  }
  return { rows, skipped };
}

function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}
