// Adding photos (with name tags blurred on the phone first) and showing them.
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../data";
import { Sheet } from "../components/Sheet";
import { Icon } from "../components/Icon";
import { applyBlur, findWriting, loadPhoto, toJpeg } from "./blur";
import { toggleAt, type Rect } from "./regions";

export interface PickedPhoto {
  blob: Blob;
  url: string; // preview on this phone
}

export const MAX_PHOTOS = 3;

/** "Add photo" button plus the photos picked so far. Each photo goes through the blur step first. */
export function PhotoAttach({ photos, onChange }: { photos: PickedPhoto[]; onChange: (p: PickedPhoto[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  return (
    <div className="field">
      <label>Photos <span className="meta">(optional)</span></label>
      <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
        {photos.map((p, i) => (
          <div key={p.url} style={{ position: "relative" }}>
            <img src={p.url} alt={`Photo ${i + 1}`} style={{ width: 84, height: 84, objectFit: "cover", borderRadius: 12, display: "block" }} />
            <button type="button" className="btn line sm" aria-label={`Remove photo ${i + 1}`}
              style={{ position: "absolute", top: -8, right: -8, padding: "2px 8px", background: "var(--card)" }}
              onClick={() => onChange(photos.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
        {photos.length < MAX_PHOTOS && (
          <button type="button" className="btn line" style={{ height: 84, minWidth: 84 }} onClick={() => input.current?.click()}>
            <Icon name="plus" size={18} /><br />Add photo
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) setFile(f);
      }} />
      <p className="note" style={{ margin: "6px 0 0" }}>Name tags and other writing are blurred on your phone before anything is uploaded.</p>
      {file && <BlurSheet file={file} onClose={() => setFile(null)} onDone={(p) => { onChange([...photos, p]); setFile(null); }} />}
    </div>
  );
}

type Phase = "loading" | "finding" | "edit";

function BlurSheet({ file, onClose, onDone }: { file: File; onClose: () => void; onDone: (p: PickedPhoto) => void }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [src, setSrc] = useState<HTMLCanvasElement | null>(null);
  const [rects, setRects] = useState<Rect[]>([]);
  const [found, setFound] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [progress, setProgress] = useState(0);
  const view = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const c = await loadPhoto(file);
        if (!alive) return;
        setSrc(c);
        setPhase("finding");
        try {
          const r = await findWriting(c, (share) => alive && setProgress(share));
          if (!alive) return;
          setRects(r);
          setFound(r.length);
        } catch {
          if (alive) setNote("The automatic name-tag finder couldn't run here. Tap each name tag to blur it.");
        }
      } catch (e) {
        if (alive) setNote(e instanceof Error ? e.message : "Couldn't open that photo.");
      }
      if (alive) setPhase("edit");
    })();
    return () => { alive = false; };
  }, [file]);

  // Draw the blurred photo with a dashed outline around each blur.
  useEffect(() => {
    if (!src || !view.current) return;
    const out = applyBlur(src, rects);
    const v = view.current;
    v.width = out.width;
    v.height = out.height;
    const ctx = v.getContext("2d")!;
    ctx.drawImage(out, 0, 0);
    ctx.setLineDash([12, 8]);
    ctx.lineWidth = Math.max(3, out.width / 300);
    ctx.strokeStyle = "#ffd400";
    for (const r of rects) ctx.strokeRect(r.x, r.y, r.w, r.h);
  }, [src, rects]);

  function tap(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!src || phase !== "edit") return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * src.width;
    const y = ((e.clientY - box.top) / box.height) * src.height;
    setRects(toggleAt(rects, x, y, src.width, src.height));
  }

  async function use() {
    if (!src) return;
    const blob = await toJpeg(applyBlur(src, rects));
    onDone({ blob, url: URL.createObjectURL(blob) });
  }

  return (
    <Sheet title="Check the photo" onClose={onClose}>
      {phase === "loading" && <p className="sub">Opening the photo…</p>}
      {phase === "finding" && <p className="sub" role="status">Looking for name tags… {Math.round(progress * 100)}% (the first time takes a little longer)</p>}
      {phase === "edit" && (
        <p className="sub" role="status">
          {found ? `Blurred ${found} spot${found === 1 ? "" : "s"} with writing, like name tags. ` : found === 0 ? "No name tags found. " : ""}
          Tap anything else to blur it. Tap a blur to undo it.
        </p>
      )}
      {note && <p className="note">{note}</p>}
      <canvas ref={view} onClick={tap} aria-label="Photo. Tap to blur or unblur a spot."
        style={{ width: "100%", borderRadius: 12, display: src ? "block" : "none", cursor: "crosshair", touchAction: "manipulation" }} />
      <div className="btns" style={{ marginTop: 12 }}>
        <button className="btn" disabled={phase !== "edit" || !src} onClick={use}>Use this photo</button>
        {rects.length > 0 && <button className="btn line" onClick={() => setRects([])}>Clear blurs</button>}
      </div>
      <p className="note">Only this blurred copy is uploaded. Faces are not blurred, so check before posting.</p>
    </Sheet>
  );
}

/** Upload picked photos (already blurred) and return their saved paths. */
export async function uploadAll(kind: "problems" | "wins", photos: PickedPhoto[]): Promise<string[]> {
  return Promise.all(photos.map((p) => api.uploadPhoto(kind, p.blob)));
}

/** Show saved photos. Tap one to open it full size. */
export function PhotoStrip({ paths }: { paths: string[] }) {
  const urls = useQuery({ queryKey: ["photoUrls", ...paths], queryFn: () => api.photoUrls(paths), enabled: paths.length > 0, staleTime: 30 * 60_000 });
  const [open, setOpen] = useState<string | null>(null);
  if (!paths.length) return null;
  return (
    <>
      <div className="row" style={{ gap: 8, flexWrap: "wrap", margin: "8px 0" }}>
        {paths.map((p, i) => urls.data?.[p] ? (
          <button key={p} type="button" onClick={() => setOpen(urls.data![p])} style={{ padding: 0, border: 0, background: "none" }} aria-label={`Open photo ${i + 1}`}>
            <img src={urls.data[p]} alt="" style={{ width: paths.length === 1 ? "100%" : 120, maxWidth: "100%", height: paths.length === 1 ? "auto" : 120, objectFit: "cover", borderRadius: 12, display: "block" }} />
          </button>
        ) : <div key={p} style={{ width: 120, height: 120, borderRadius: 12, background: "var(--line)" }} />)}
      </div>
      {open && (
        <div className="scrim" onClick={() => setOpen(null)} style={{ display: "grid", placeItems: "center", padding: 16 }}>
          <img src={open} alt="" style={{ maxWidth: "100%", maxHeight: "90vh", borderRadius: 12 }} />
        </div>
      )}
    </>
  );
}
