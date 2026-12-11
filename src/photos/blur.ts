// Photo privacy, all on the phone: shrink the photo, find writing (like name tags),
// and pixelate it so it can't be read. Only the blurred copy is ever uploaded.
import { looksLikeText, merge, pad, type Rect } from "./regions";

const MAX_SIDE = 1600;

/** Open a picked photo, upright and no bigger than we need. */
export async function loadPhoto(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  const src: CanvasImageSource & { width: number; height: number } = bmp ?? (await imgFromFile(file));
  const scale = Math.min(1, MAX_SIDE / Math.max(src.width, src.height));
  const c = document.createElement("canvas");
  c.width = Math.round(src.width * scale);
  c.height = Math.round(src.height * scale);
  c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
  bmp?.close();
  return c;
}

function imgFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That file isn't a photo the app can open."));
    img.src = URL.createObjectURL(file);
  });
}

type Worker = Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>>;
let worker: Promise<Worker> | null = null;

/** The text finder downloads once (about 3 MB) the first time someone adds a photo. */
function getWorker(): Promise<Worker> {
  if (!worker) {
    worker = (async () => {
      const { createWorker } = await import("tesseract.js");
      const base = new URL("./ocr/", window.location.href).href;
      const w = await createWorker("eng", 1, { workerPath: base + "worker.min.js", corePath: base, langPath: base.replace(/\/$/, ""), gzip: true });
      return w;
    })();
    worker.catch(() => { worker = null; });
  }
  return worker;
}

/**
 * Boxes around any readable writing in the photo, padded so a whole name tag is covered.
 * Text in photos is hard to find, so it looks several ways: the whole photo as scattered text,
 * the whole photo as a block, and each quarter up close (name tags are often small).
 */
export async function findWriting(canvas: HTMLCanvasElement, onProgress?: (share: number) => void): Promise<Rect[]> {
  const w = await getWorker();
  const { PSM } = await import("tesseract.js");
  const W = canvas.width, H = canvas.height;
  const tiles: (Rect & { psm: string })[] = [
    { x: 0, y: 0, w: W, h: H, psm: PSM.SPARSE_TEXT },
    { x: 0, y: 0, w: W, h: H, psm: PSM.SINGLE_BLOCK },
  ];
  // Overlapping quarters, so a tag on a seam is still whole in one of them.
  const tw = Math.round(W * 0.6), th = Math.round(H * 0.6);
  for (const x of [0, W - tw]) for (const y of [0, H - th]) tiles.push({ x, y, w: tw, h: th, psm: PSM.SINGLE_BLOCK });

  const boxes: Rect[] = [];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    const crop = document.createElement("canvas");
    crop.width = t.w;
    crop.height = t.h;
    crop.getContext("2d")!.drawImage(canvas, t.x, t.y, t.w, t.h, 0, 0, t.w, t.h);
    await w.setParameters({ tessedit_pageseg_mode: t.psm as never });
    const { data } = await w.recognize(crop, {}, { blocks: true, text: false });
    for (const block of data.blocks ?? []) {
      for (const para of block.paragraphs) {
        for (const line of para.lines) {
          for (const word of line.words) {
            if (!looksLikeText(word.text, word.confidence)) continue;
            const b = word.bbox;
            boxes.push(pad({ x: t.x + b.x0, y: t.y + b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 }, 0.35, W, H));
          }
        }
      }
    }
    onProgress?.((i + 1) / tiles.length);
  }
  return merge(boxes);
}

/** A copy of the photo with each box pixelated into big blocks (works on every phone browser). */
export function applyBlur(src: HTMLCanvasElement, rects: Rect[]): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext("2d")!;
  ctx.drawImage(src, 0, 0);
  const tiny = document.createElement("canvas");
  const t = tiny.getContext("2d")!;
  for (const r of rects) {
    const x = Math.floor(r.x), y = Math.floor(r.y), w = Math.ceil(r.w), h = Math.ceil(r.h);
    if (w < 2 || h < 2) continue;
    const block = Math.max(12, Math.round(Math.max(w, h) / 6));
    tiny.width = Math.max(1, Math.round(w / block));
    tiny.height = Math.max(1, Math.round(h / block));
    t.imageSmoothingEnabled = true;
    t.drawImage(src, x, y, w, h, 0, 0, tiny.width, tiny.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tiny, 0, 0, tiny.width, tiny.height, x, y, w, h);
  }
  return out;
}

export function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't save the photo."))), "image/jpeg", 0.82));
}
