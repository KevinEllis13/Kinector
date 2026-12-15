// Plain drafts for the assistant when AI isn't set up (and the cleanup of what AI sends back).
export interface Draft { subject: string; body: string }

const first = (name: string) => name.trim().split(/\s+/)[0] || "";
const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** What a missing-student note should say, before AI or the admin changes it. */
export function missingFacts(student: string, weeks: number): string {
  return `${student} has missed the last ${weeks} weeks in a row`;
}

/**
 * A simple draft: greeting, what the admin said (or a kind check-in), sign-off.
 * `toName` is who it's for; `about` is a student's name when writing to a parent.
 */
export function plainDraft(opts: { channel: "text" | "email"; toName: string; from: string; org: string; said: string; about?: string; weeks?: number }): Draft {
  const hi = first(opts.toName) ? `Hi ${first(opts.toName)}` : "Hi";
  const me = first(opts.from);
  let middle = opts.said.trim();
  if (!middle && opts.about) {
    const kid = first(opts.about);
    middle = opts.weeks
      ? `We've missed ${kid} the last ${opts.weeks} weeks and wanted to check in. We'd love to see ${kid} again soon! Is there anything we can be praying about?`
      : `Just checking in on ${kid}. Is there anything we can be praying about?`;
  }
  if (!middle) middle = "Just wanted to check in and say thanks for being part of this.";
  if (opts.channel === "text") {
    return { subject: "", body: `${hi}, this is ${me} from ${opts.org}. ${middle} - ${me}` };
  }
  const subject = opts.about ? `Checking in about ${first(opts.about)}` : `A note from ${opts.org}`;
  return { subject, body: `${hi},\n\n${middle}\n\nThanks,\n${me}` };
}

export function cleanDraft(o: Record<string, unknown> | null, fallback: Draft): Draft {
  if (!o || !s(o.body)) return fallback;
  return { subject: s(o.subject) || fallback.subject, body: s(o.body) };
}

/** A link that opens the admin's own email app with the draft filled in. */
export function mailtoLink(to: string[], d: Draft): string {
  const list = to.filter(Boolean);
  const head = list.length === 1 ? encodeURIComponent(list[0]) : "";
  const params = [
    list.length > 1 ? `bcc=${list.map(encodeURIComponent).join(",")}` : "",
    `subject=${encodeURIComponent(d.subject)}`,
    `body=${encodeURIComponent(d.body)}`,
  ].filter(Boolean).join("&");
  return `mailto:${head}?${params}`;
}
