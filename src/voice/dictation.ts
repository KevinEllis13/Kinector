// Speech-to-text. In the iPhone app this is Apple's own speech recognition (nativeDictation.ts).
// On the web it's the browser's built-in speech recognition (Chrome, Edge, Safari).
// Where it is missing (for example some iPhone home-screen apps), people tap the mic on
// their phone's keyboard instead, which works everywhere.

import { isNativeApp } from "../lib/native";
import { startNativeDictation } from "./nativeDictation";

/* Minimal typings for the Web Speech API, which TypeScript's DOM library leaves out. */
interface SpeechAlternative { transcript: string }
interface SpeechResult { isFinal: boolean; 0: SpeechAlternative; length: number }
interface SpeechEvent { resultIndex: number; results: ArrayLike<SpeechResult> }
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const dictationSupported = () => isNativeApp || ctor() !== null;

export interface DictationHandlers {
  onText: (finalText: string, interim: string) => void;
  onEnd: () => void;
  onError: (reason: "denied" | "no-speech" | "failed") => void;
}

/** Starts listening. Call the returned function to stop. Keeps listening through pauses. */
export function startDictation(h: DictationHandlers): () => void {
  if (isNativeApp) return startNativeDictation(h);
  const C = ctor();
  if (!C) {
    h.onError("failed");
    return () => {};
  }
  let finalText = "";
  let stopped = false;
  let rec: Recognition;

  const begin = () => {
    rec = new C();
    rec.lang = navigator.language || "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText = (finalText + " " + r[0].transcript).trim();
        else interim += r[0].transcript;
      }
      h.onText(finalText, interim.trim());
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        stopped = true;
        h.onError("denied");
      } else if (e.error === "no-speech") {
        /* keep going; onend restarts */
      } else if (e.error !== "aborted") {
        stopped = true;
        h.onError("failed");
      }
    };
    // Browsers end recognition after a pause; restart until the person taps stop.
    rec.onend = () => {
      if (stopped) h.onEnd();
      else {
        try {
          begin();
        } catch {
          stopped = true;
          h.onEnd();
        }
      }
    };
    rec.start();
  };

  try {
    begin();
  } catch {
    h.onError("failed");
  }
  return () => {
    stopped = true;
    try {
      rec.stop();
    } catch {
      h.onEnd();
    }
  };
}
