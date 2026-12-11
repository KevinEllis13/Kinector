import { useEffect, type ReactNode } from "react";

/** A panel that slides up from the bottom, like the prototype's voice and invite sheets. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="row">
          <h3 className="grow">{title}</h3>
          <button className="btn line sm" onClick={onClose}>Cancel</button>
        </div>
        {children}
      </div>
    </div>
  );
}
