import { describe, expect, it } from "vitest";
import { Heard } from "../voice/heard";

const say = (...parts: string[]) => {
  const h = new Heard();
  parts.forEach((p) => h.partial(p));
  h.keep();
  return h.kept;
};

describe("putting a long dictation together", () => {
  it("replaces each partial with the fuller one", () => {
    expect(say("Two", "Two boys", "Two boys argued tonight")).toBe("Two boys argued tonight");
  });
  it("keeps earlier words when Apple starts over after a pause", () => {
    expect(say("Two boys argued tonight", "I", "I need help")).toBe("Two boys argued tonight I need help");
  });
  it("lets Apple correct itself without repeating words", () => {
    expect(say("Too boys are", "Two boys argued")).toBe("Two boys argued");
    expect(say("Marcus said that he", "Marcus said")).toBe("Marcus said");
  });
});
