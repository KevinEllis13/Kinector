import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, type AiContext, type VoiceKind } from "../data";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { dictationSupported, startDictation } from "./dictation";

type Phase = "idle" | "listen" | "type" | "think" | "review";
const MAX_SECONDS = 180;

export interface ReviewProps {
  said: string;
  ai: Record<string, unknown> | null;
  /** Shown above the form when AI did not run, so people know why. */
  aiNote: string;
}

interface Props {
  kind: VoiceKind;
  title: string;
  hint: string;
  context?: AiContext;
  startTyping?: boolean;
  thinking?: string;
  onClose: () => void;
  review: (r: ReviewProps) => ReactNode;
}

/** Voice first: tap, talk, AI writes it up, you check it. Typing is always there too. */
export function VoiceSheet({ kind, title, hint, context, startTyping, thinking, onClose, review }: Props) {
  const canDictate = dictationSupported();
  const [phase, setPhase] = useState<Phase>(startTyping ? "type" : "idle");
  const [heard, setHeard] = useState("");
  const [interim, setInterim] = useState("");
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<ReviewProps | null>(null);
  const stopRef = useRef<() => void>(() => {});
  const textRef = useRef("");
  const typedRef = useRef<HTMLTextAreaElement>(null);
  const alive = useRef(true);

  useEffect(() => () => { alive.current = false; stopRef.current(); }, []);

  useEffect(() => {
    if (phase !== "listen") return;
    const t = setInterval(() => setSecs((s) => {
      if (s + 1 >= MAX_SECONDS) stop();
      return s + 1;
    }), 1000);
    return () => clearInterval(t);
  }, [phase]);

  useEffect(() => {
    if (phase === "type") setTimeout(() => typedRef.current?.focus(), 50);
  }, [phase]);

  async function summarize(text: string) {
    textRef.current = text;
    setPhase("think");
    let ai: Record<string, unknown> | null = null;
    let aiNote = "";
    try {
      ai = await api.summarize(kind, text, context);
      if (!ai) aiNote = api.mode === "demo"
        ? "The demo has no AI connected, so your words are shown as you said them."
        : "The AI summary didn't come through, so your words are shown as you said them.";
    } catch {
      aiNote = "The AI summary didn't come through, so your words are shown as you said them.";
    }
    if (!alive.current) return;
    setResult({ said: text, ai, aiNote });
    setPhase("review");
  }

  function start() {
    if (!canDictate) {
      setPhase("type");
      return;
    }
    setErr("");
    setHeard("");
    setInterim("");
    setSecs(0);
    textRef.current = "";
    setPhase("listen");
    stopRef.current = startDictation({
      onText: (f, i) => {
        setHeard(f);
        setInterim(i);
        textRef.current = (f + " " + i).trim();
      },
      onEnd: () => {
        if (!alive.current) return;
        const text = textRef.current.trim();
        if (!text) {
          setErr("I didn't catch anything. Try the mic again, or type it.");
          setPhase("type");
        } else summarize(text);
      },
      onError: (why) => {
        if (!alive.current) return;
        setErr(why === "denied" ? "The microphone wasn't allowed, so type it instead (or tap the mic on your keyboard)." : "The mic couldn't start. Tap the mic again, or type it.");
        setPhase("type");
      },
    });
  }

  function stop() {
    stopRef.current();
  }

  let body: ReactNode;
  if (phase === "idle") {
    body = (
      <>
        <p className="sub">{hint}</p>
        <div className="center">
          <button className="mic big" style={{ margin: "16px auto" }} onClick={start} aria-label="Start talking"><Icon name="mic" /></button>
          <div className="ttl">Tap to talk</div>
          {!canDictate && <p className="note">On this device, tap the mic on your phone's keyboard to talk.</p>}
          <div className="btns" style={{ justifyContent: "center", marginTop: 14 }}>
            <button className="btn line sm" onClick={() => setPhase("type")}>Type instead</button>
          </div>
        </div>
      </>
    );
  } else if (phase === "listen") {
    const live = (heard + " " + interim).trim();
    body = (
      <>
        <div className="center">
          <div className="timer">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</div>
          <div className="wave">{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 0.1}s` }} />)}</div>
        </div>
        <p className="quote" aria-live="polite" style={{ minHeight: "3em", color: "var(--ink)" }}>{live || "Listening… start talking."}</p>
        <div className="center">
          <button className="mic big rec" style={{ margin: "10px auto" }} onClick={stop} aria-label="Stop and write it up"><Icon name="stop" /></button>
          <div className="meta">Tap when you're done</div>
        </div>
      </>
    );
  } else if (phase === "type") {
    body = (
      <>
        {err && <p className="err">{err}</p>}
        <div className="field">
          <label htmlFor="vs-typed">Say it or type it</label>
          <textarea id="vs-typed" ref={typedRef} placeholder="What do you want to say?" />
        </div>
        <p className="note">Tip: tap the mic on your phone's keyboard to talk instead of typing.</p>
        <button className="btn full" onClick={() => {
          const t = typedRef.current?.value.trim();
          if (t) summarize(t);
        }}>{kind === "problem" ? "Summarize" : "Continue"}</button>
      </>
    );
  } else if (phase === "think") {
    body = (
      <div className="center" style={{ padding: "30px 0" }} role="status">
        <div className="ttl">{thinking ?? "Writing it up…"}</div>
        <p className="meta">AI is turning what you said into {kind === "problem" ? "a summary for coordinators" : "clean text"}.</p>
        {textRef.current && <p className="quote" style={{ textAlign: "left" }}>{textRef.current}</p>}
      </div>
    );
  } else if (result) {
    body = review(result);
  }

  return <Sheet title={title} onClose={onClose}>{body}</Sheet>;
}

/** "What you said" fold-out plus any note about AI, shown under each review form. */
export function SaidFooter({ said, aiNote }: { said: string; aiNote: string }) {
  return (
    <>
      {aiNote && <p className="note">{aiNote}</p>}
      <details><summary className="meta">What you said</summary><p className="quote">{said}</p></details>
    </>
  );
}
