// Pure geometry for blur regions (kept separate so it can be tested).
export interface Rect { x: number; y: number; w: number; h: number }

/** Grow a box by a share of its size on every side, kept inside the picture. */
export function pad(r: Rect, share: number, maxW: number, maxH: number): Rect {
  const dx = Math.max(r.w * share, r.h * 0.6);
  const dy = r.h * Math.max(share, 0.6);
  const x = Math.max(0, r.x - dx);
  const y = Math.max(0, r.y - dy);
  return { x, y, w: Math.min(maxW, r.x + r.w + dx) - x, h: Math.min(maxH, r.y + r.h + dy) - y };
}

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const union = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** Join boxes that touch, so one name tag becomes one blur. */
export function merge(rects: Rect[]): Rect[] {
  const out = [...rects];
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < out.length && !changed; i++) {
      for (let j = i + 1; j < out.length; j++) {
        if (overlaps(out[i], out[j])) {
          out[i] = union(out[i], out[j]);
          out.splice(j, 1);
          changed = true;
          break;
        }
      }
    }
  }
  return out;
}

/** A tap adds a blur box centred on the finger (about a name tag's size), or removes the box it lands in. */
export function toggleAt(rects: Rect[], x: number, y: number, imgW: number, imgH: number): Rect[] {
  const hit = rects.findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  if (hit >= 0) return rects.filter((_, i) => i !== hit);
  const w = Math.round(Math.max(imgW, imgH) * 0.16);
  const h = Math.round(w * 0.6);
  const bx = Math.max(0, Math.min(imgW - w, x - w / 2));
  const by = Math.max(0, Math.min(imgH - h, y - h / 2));
  return [...rects, { x: bx, y: by, w: Math.min(w, imgW), h: Math.min(h, imgH) }];
}

/** Text the finder read that is likely a word (not noise). */
export const looksLikeText = (s: string, confidence: number) => confidence >= 45 && (s.match(/[A-Za-z]/g)?.length ?? 0) >= 2;
