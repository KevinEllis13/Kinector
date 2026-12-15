import { describe, expect, it } from "vitest";
import { looksLikeText, merge, pad, toggleAt } from "../photos/regions";

describe("blur regions", () => {
  it("pads a box and keeps it inside the photo", () => {
    const r = pad({ x: 5, y: 5, w: 100, h: 20 }, 0.35, 200, 200);
    expect(r.x).toBe(0);
    expect(r.y).toBe(0);
    expect(r.x + r.w).toBeLessThanOrEqual(200);
    expect(r.w).toBeGreaterThan(100);
  });
  it("joins touching boxes into one", () => {
    const m = merge([{ x: 0, y: 0, w: 10, h: 10 }, { x: 8, y: 2, w: 10, h: 10 }, { x: 50, y: 50, w: 5, h: 5 }]);
    expect(m).toHaveLength(2);
    expect(m[0]).toEqual({ x: 0, y: 0, w: 18, h: 12 });
  });
  it("tap adds a blur, tap again removes it", () => {
    const one = toggleAt([], 100, 100, 1000, 800);
    expect(one).toHaveLength(1);
    expect(toggleAt(one, 100, 100, 1000, 800)).toHaveLength(0);
  });
  it("ignores noise", () => {
    expect(looksLikeText("JAKE", 80)).toBe(true);
    expect(looksLikeText("|", 90)).toBe(false);
    expect(looksLikeText("Jake", 20)).toBe(false);
  });
});
