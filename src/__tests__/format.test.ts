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
