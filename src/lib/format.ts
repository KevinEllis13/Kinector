import type { Member, Role } from "../data/types";

export const COLORS = ["#2347c8", "#d94e22", "#1d7f53", "#8a4fd1", "#c8352a", "#0f7c8c", "#a26c00", "#5b6472"];

/** Digits only, with US country code added to 10-digit numbers. */
export function normalizePhone(input: string): string {
  const d = input.replace(/\D/g, "");
  return d.length === 10 ? "1" + d : d;
}

/** (555) 340-1193 while typing, from any input. */
export function formatPhone(input: string): string {
  let d = input.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  d = d.slice(0, 10);
  if (d.length > 6) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length > 3) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return d;
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

export const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

export const isStaff = (r: Role) => r === "admin" || r === "staff";
export const isOversight = (r: Role) => r !== "leader";

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Ministry admin",
  staff: "Staff",
  coordinator: "Coordinator",
  leader: "Leader",
};

export function daysSince(iso: string | undefined, now = Date.now()): number | null {
  if (!iso) return null;
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 864e5));
}

/** "Just now", "3h ago", "Yesterday", "Mon", "Dec 2" */
export function relTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const mins = Math.round((now.getTime() - d.getTime()) / 6e4);
  if (mins < 2) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (d.getTime() >= startOfToday) return `${Math.round(mins / 60)}h ago`;
  if (d.getTime() >= startOfToday - 864e5) return "Yesterday";
  if (d.getTime() >= startOfToday - 6 * 864e5) return d.toLocaleDateString("en-US", { weekday: "short" });
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function monthYear(date: string | null): string {
  if (!date) return "";
  return new Date(date + "T12:00:00").toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function sortByName<T extends Pick<Member, "name">>(list: T[]): T[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name));
}

/** Today's date on this device as YYYY-MM-DD (never UTC). */
export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDays(date: string, days: number): string {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() + days);
  return localDate(d);
}

/** "Wed, Dec 16" */
export function dayLabel(date: string): string {
  return new Date(date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** "Sun, Dec 13 at 4:00 PM" */
export function whenLabel(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} at ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

/** The next given weekday (0 = Sunday) on or after a date. */
export function nextWeekday(day: number, from = new Date()): string {
  const d = new Date(from);
  d.setDate(d.getDate() + ((day - d.getDay() + 7) % 7));
  return localDate(d);
}

/** The Monday of the week that holds this date (YYYY-MM-DD). */
export function mondayOf(date: string): string {
  const d = new Date(date + "T12:00:00");
  return addDays(date, -((d.getDay() + 6) % 7));
}

/** A plain email check, good enough to tell an email from a phone number. */
export function isEmail(input: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.trim());
}
