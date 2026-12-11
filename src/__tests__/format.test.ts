import { describe, expect, it } from "vitest";
import { daysSince, formatPhone, normalizePhone } from "../lib/format";
import { cleanProblem } from "../voice/shapes";

describe("phone numbers", () => {
  it("formats as you type", () => {
    expect(formatPhone("5553401193")).toBe("(555) 340-1193");
    expect(formatPhone("555")).toBe("555");
    expect(formatPhone("15553401193")).toBe("(555) 340-1193");
  });
  it("normalizes to digits with US country code", () => {
    expect(normalizePhone("(555) 340-1193")).toBe("15553401193");
    expect(normalizePhone("+1 555 340 1193")).toBe("15553401193");
  });
});

describe("last connected", () => {
  it("counts whole days", () => {
    const now = Date.parse("2026-12-11T12:00:00Z");
    expect(daysSince("2026-12-01T12:00:00Z", now)).toBe(10);
    expect(daysSince(undefined, now)).toBeNull();
  });
});

describe("AI problem summary", () => {
  it("falls back to the spoken words when AI is unavailable", () => {
    const p = cleanProblem(null, "Isaiah has missed three weeks. Help?");
    expect(p.title).toBe("Isaiah has missed three weeks");
    expect(p.what).toBe("Isaiah has missed three weeks. Help?");
    expect(p.urgency).toBe("Normal");
  });
  it("never trusts an unexpected urgency value", () => {
    expect(cleanProblem({ title: "x", urgency: "EXTREME" }, "x").urgency).toBe("Normal");
    expect(cleanProblem({ title: "x", urgency: "Urgent" }, "x").urgency).toBe("Urgent");
  });
});

import { currentPack, missingStreak, weeklyTotals } from "../lib/week";
import type { Pack, Student } from "../data/types";

describe("weekly pack and attendance helpers", () => {
  const pack = (id: string, forDate: string, sendAt: string) =>
    ({ id, forDate, sendAt, audience: [], mine: { opened: false, watched: false, read: false } }) as unknown as Pack;
  it("shows the soonest sent pack that hasn't happened yet", () => {
    const now = new Date("2026-12-11T12:00:00");
    const packs = [pack("old", "2026-12-09", "2026-12-06T00:00:00Z"), pack("this", "2026-12-16", "2026-12-10T00:00:00Z"), pack("later", "2026-12-23", "2026-12-20T00:00:00Z")];
    expect(currentPack(packs, now)?.id).toBe("this");
  });
  it("flags students who missed their group's last 3 nights", () => {
    const s = (id: string): Student => ({ id, name: id, grade: "", leaderMemberId: "L", groupId: null });
    const nights = ["2026-11-25", "2026-12-02", "2026-12-09"].map((date) => ({ leaderMemberId: "L", date, present: ["a"], guests: 0 }));
    nights.push({ leaderMemberId: "L", date: "2026-11-18", present: ["a", "b"], guests: 1 });
    expect(missingStreak([s("a"), s("b")], nights).map((x) => x.student.id)).toEqual(["b"]);
    expect(weeklyTotals(nights)[0]).toEqual({ date: "2026-11-18", total: 3, guests: 1 });
  });
});
