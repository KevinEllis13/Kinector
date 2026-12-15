// Profile photos: pick one, crop it to a square on the phone, upload a small copy.
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, type Member } from "../data";
import { keys } from "../data/hooks";
import { ErrorNote } from "../components/bits";
import { useToast } from "../components/Toast";
import { loadPhoto, toJpeg } from "./blur";

const SIDE = 400;

/** The middle square of the photo, 400 by 400. */
export async function squarePhoto(file: File): Promise<Blob> {
  const src = await loadPhoto(file);
  const side = Math.min(src.width, src.height);
  const c = document.createElement("canvas");
  c.width = c.height = Math.min(SIDE, side);
  c.getContext("2d")!.drawImage(src, (src.width - side) / 2, (src.height - side) / 2, side, side, 0, 0, c.width, c.height);
  return toJpeg(c);
}

/** "Add photo" / "Change photo" / "Remove" under a big avatar. */
export function PhotoButtons({ m, onSaved, mine }: { m: Member; onSaved?: (m: Member) => void; mine?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function save(photo: Blob | null) {
    setBusy(true);
    setError(null);
    try {
      const saved = await api.setPhoto(m.id, photo);
      await qc.invalidateQueries({ queryKey: keys.members });
      onSaved?.(saved);
      toast(photo ? "Photo saved" : "Photo removed");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: 8 }}>
      <input ref={input} type="file" accept="image/*" hidden aria-label={mine ? "Choose your photo" : `Choose a photo of ${m.name}`}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            await save(await squarePhoto(file));
          } catch (err) {
            setError(err);
          }
        }} />
      <div className="btns" style={{ justifyContent: "center" }}>
        <button type="button" className="btn ghost sm" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? "Saving…" : m.photo ? "Change photo" : "Add photo"}
        </button>
        {m.photo && !busy && <button type="button" className="btn line sm" onClick={() => void save(null)}>Remove</button>}
      </div>
      <ErrorNote error={error} />
    </div>
  );
}
