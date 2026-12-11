import { describe, expect, it } from "vitest";
import { cleanIdeas, ideasFor } from "../lib/goalIdeas";
import { mondayOf } from "../lib/format";

describe("goal ideas", () => {
  it("matches what the admin said, skips goals they have", () => {
    const out = ideasFor("church", "I want more students baptized and saved this year", [], ["Baptisms"]);
    expect(out.map((g) => g.title)).toContain("First-time salvations");
    expect(out.map((g) => g.title)).not.toContain("Baptisms");
  });
  it("includes picked ideas", () => {
    expect(ideasFor("sports", "", ["Wins this season"], []).map((g) => g.title)).toEqual(["Wins this season"]);
  });
  it("drops bad AI rows", () => {
    expect(cleanIdeas({ goals: [{ title: "Baptisms", target: 30, unit: "people", category: "Faith steps", why: "" }, { title: "", target: 5 }, { title: "x", target: -1 }] })).toHaveLength(1);
    expect(cleanIdeas(null)).toEqual([]);
  });
});

describe("mondayOf", () => {
  it("finds the Monday", () => {
    expect(mondayOf("2026-12-11")).toBe("2026-12-07"); // Friday
    expect(mondayOf("2026-12-13")).toBe("2026-12-07"); // Sunday
    expect(mondayOf("2026-12-07")).toBe("2026-12-07");
  });
});
