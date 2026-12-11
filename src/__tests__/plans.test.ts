import { describe, expect, it } from "vitest";
import { PLANS, money, planOf, seats, yearly } from "../lib/plans";

describe("plans", () => {
  it("yearly is two months free", () => {
    expect(yearly(planOf("starter"))).toBe(290);
  });
  it("unknown or missing plan means free", () => {
    expect(planOf(undefined).key).toBe("free");
  });
  it("counts seats", () => {
    expect(seats(planOf("free"), 8)).toEqual({ label: "8 of 10 people", over: false, near: true });
    expect(seats(planOf("free"), 11).over).toBe(true);
    expect(seats(planOf("unlimited"), 500).over).toBe(false);
  });
  it("prices go up with each plan", () => {
    const m = PLANS.map((p) => p.monthly);
    expect([...m].sort((a, b) => a - b)).toEqual(m);
    expect(money(14.5)).toBe("$14.50");
  });
});
