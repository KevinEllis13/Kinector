import { describe, expect, it } from "vitest";
import { divisionOf, groupTextBody, nextSendTime, parseContacts, segments } from "../lib/texting";

describe("texting rules", () => {
  it("puts grades in the right school", () => {
    expect(divisionOf("7")).toBe("ms");
    expect(divisionOf("11th")).toBe("hs");
    expect(divisionOf("", "Middle School")).toBe("ms");
    expect(divisionOf("")).toBeNull();
  });
  it("counts texts per person", () => {
    expect(segments("a".repeat(160))).toBe(1);
    expect(segments("a".repeat(161))).toBe(2);
    expect(segments("🙌 hi")).toBe(1);
    expect(segments("🙌".repeat(40))).toBe(2);
  });
  it("adds the church name and STOP line", () => {
    expect(groupTextBody("Hope Valley", " Party Wednesday ")).toBe("Hope Valley: Party Wednesday Reply STOP to opt out.");
  });
  it("holds late texts until 8 AM", () => {
    const late = new Date(2026, 11, 10, 22, 30);
    const t = nextSendTime(late);
    expect([t.getDate(), t.getHours()]).toEqual([11, 8]);
    const noon = new Date(2026, 11, 10, 12);
    expect(nextSendTime(noon)).toBe(noon);
  });
  it("reads pasted spreadsheet rows", () => {
    const { rows, skipped } = parseContacts(
      "Student name\tGrade\tStudent cell\tParent name\tParent cell\nJake Morris\t9th\t(555) 201-3344\tKaren Morris\t555-201-9988\nBad Row, 9, 12, Mom, 3\n\"Lee, Ann\", 7, , Tom Lee, 5552019000",
    );
    expect(rows).toEqual([
      { name: "Jake Morris", grade: "9", studentPhone: "15552013344", parentName: "Karen Morris", parentPhone: "15552019988" },
      { name: "Lee, Ann", grade: "7", studentPhone: "", parentName: "Tom Lee", parentPhone: "15552019000" },
    ]);
    expect(skipped).toHaveLength(1);
  });
});
