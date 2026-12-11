import type { AttendanceNight, Pack, Student } from "../data/types";
import { localDate } from "./format";

/** The pack to show as "this week": the soonest one not yet past, or else the latest one. */
export function currentPack(packs: Pack[], now = new Date()): Pack | undefined {
  const today = localDate(now);
  const sent = packs.filter((p) => p.sendAt <= now.toISOString());
  const upcoming = sent.filter((p) => p.forDate >= today).sort((a, b) => a.forDate.localeCompare(b.forDate));
  return upcoming[0] ?? [...sent].sort((a, b) => b.forDate.localeCompare(a.forDate))[0];
}

/** Students absent from their group's last `n` recorded nights in a row. */
export function missingStreak(students: Student[], nights: AttendanceNight[], n = 3): { student: Student; missed: number }[] {
  const out: { student: Student; missed: number }[] = [];
  for (const s of students) {
    const theirs = nights.filter((x) => x.leaderMemberId === s.leaderMemberId).sort((a, b) => b.date.localeCompare(a.date));
    let missed = 0;
    for (const night of theirs) {
      if (night.present.includes(s.id)) break;
      missed++;
    }
    if (missed >= n) out.push({ student: s, missed });
  }
  return out.sort((a, b) => b.missed - a.missed);
}

/** Total here (students + guests) per date, oldest first. */
export function weeklyTotals(nights: AttendanceNight[]): { date: string; total: number; guests: number }[] {
  const by = new Map<string, { total: number; guests: number }>();
  for (const n of nights) {
    const t = by.get(n.date) ?? { total: 0, guests: 0 };
    t.total += n.present.length + n.guests;
    t.guests += n.guests;
    by.set(n.date, t);
  }
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, t]) => ({ date, ...t }));
}
