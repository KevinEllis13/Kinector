/**
 * Puts a long dictation together. Apple sends the whole stretch so far each time, but after a pause it can
 * start over with only the new words. When that happens, the earlier words are kept instead of lost.
 */
export class Heard {
  kept = "";
  now = "";

  partial(text: string) {
    const next = text.trim();
    if (this.now && startedOver(this.now, next)) this.keep();
    this.now = next;
  }
  keep() {
    this.kept = `${this.kept} ${this.now}`.trim();
    this.now = "";
  }
}

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, "").split(/\s+/).filter(Boolean);

/** Far fewer words than before, and not the same opening: a new stretch, not a correction. */
function startedOver(before: string, next: string) {
  const a = words(before), b = words(next);
  return a.length >= 3 && b.length <= a.length / 2 && b[0] !== a[0];
}
