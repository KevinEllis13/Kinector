import { describe, expect, it } from "vitest";
import { cleanDraft, mailtoLink, plainDraft } from "../lib/drafts";

describe("assistant drafts", () => {
  it("writes a check-in to a parent about a missing student", () => {
    const d = plainDraft({ channel: "text", toName: "Angela Thompson", from: "KevyK Ellis", org: "Hope Valley Church", said: "", about: "Ava Thompson", weeks: 3 });
    expect(d.body).toMatch(/^Hi Angela, this is KevyK from Hope Valley Church\./);
    expect(d.body).toContain("missed Ava the last 3 weeks");
  });
  it("email has a subject and greeting", () => {
    const d = plainDraft({ channel: "email", toName: "", from: "Kev", org: "HVC", said: "Forms due Sunday." });
    expect(d.subject).toBe("A note from HVC");
    expect(d.body.startsWith("Hi,\n\nForms due Sunday.")).toBe(true);
  });
  it("keeps the plain draft when AI sends nothing", () => {
    expect(cleanDraft(null, { subject: "a", body: "b" }).body).toBe("b");
    expect(cleanDraft({ subject: "", body: "AI text" }, { subject: "a", body: "b" })).toEqual({ subject: "a", body: "AI text" });
  });
  it("uses bcc for groups so parents don't see each other", () => {
    expect(mailtoLink(["a@x.com"], { subject: "Hi there", body: "x" })).toBe("mailto:a%40x.com?subject=Hi%20there&body=x");
    expect(mailtoLink(["a@x.com", "b@x.com"], { subject: "s", body: "b" })).toMatch(/^mailto:\?bcc=a%40x\.com,b%40x\.com&/);
  });
});
