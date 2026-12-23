// Dictation in the iPhone app, using Apple's speech recognition.
import { SpeechRecognition } from "@capacitor-community/speech-recognition";
import type { DictationHandlers } from "./dictation";
import { Heard } from "./heard";

const SETTLE_MS = 700; // after "stop", Apple sends its final wording a moment later

export function startNativeDictation(h: DictationHandlers): () => void {
  const heard = new Heard();
  let stopped = false; // the person tapped stop
  let over = false;
  let startedAt = 0;

  const finish = () => {
    if (over) return;
    over = true;
    void SpeechRecognition.removeAllListeners();
    h.onEnd();
  };
  const fail = (why: "denied" | "failed") => {
    if (over) return;
    over = true;
    void SpeechRecognition.removeAllListeners();
    h.onError(why);
  };
  const listen = async () => {
    startedAt = Date.now();
    await SpeechRecognition.start({ language: navigator.language || "en-US", partialResults: true, popup: false });
  };

  void (async () => {
    try {
      const { speechRecognition } = await SpeechRecognition.requestPermissions();
      if (speechRecognition !== "granted") return fail("denied");
      await SpeechRecognition.addListener("partialResults", ({ matches }) => {
        if (over || !matches?.[0]) return;
        heard.partial(matches[0]);
        h.onText(heard.kept, heard.now);
      });
      await SpeechRecognition.addListener("listeningState", ({ status }) => {
        if (status !== "stopped" || over) return;
        if (stopped) return void setTimeout(finish, SETTLE_MS);
        // Apple ends each stretch after about a minute or a long pause. Keep what was heard and listen again,
        // unless it's ending straight away (then something is wrong, so stop here).
        heard.keep();
        if (Date.now() - startedAt < 1500) return finish();
        setTimeout(() => { if (!stopped && !over) listen().catch(finish); }, 250);
      });
      if (stopped) return finish();
      await listen();
    } catch {
      fail("failed");
    }
  })();

  return () => {
    if (stopped) return;
    stopped = true;
    SpeechRecognition.stop().catch(() => {});
    setTimeout(finish, SETTLE_MS * 2); // even if Apple never answers
  };
}
