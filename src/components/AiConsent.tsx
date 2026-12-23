import { useEffect, useState } from "react";
import { aiChoice, setAiAsker, setAiChoice } from "../lib/aiConsent";
import { sitePage } from "../lib/native";

/** Asks once before the first time words are sent to the AI service. Sits above every other sheet. */
export function AiConsentHost() {
  const [answer, setAnswer] = useState<((yes: boolean) => void) | null>(null);
  useEffect(() => {
    setAiAsker(() => new Promise<boolean>((resolve) => setAnswer(() => resolve)));
    return () => setAiAsker(null);
  }, []);
  if (!answer) return null;
  const pick = (yes: boolean) => { answer(yes); setAnswer(null); };
  return (
    <div className="scrim" style={{ zIndex: 30 }}>
      <div className="sheet" role="alertdialog" aria-modal="true" aria-label="Use AI to write this up?">
        <h3>Use AI to write this up?</h3>
        <p>Kinector can send your words to <b>Claude, an AI service made by Anthropic</b>, which turns them into a clean summary or draft.</p>
        <p className="meta">What's sent: what you said or typed, your name and role, your team's name, and the details the summary needs (such as the names on your list). It's used only to write your text. You always check it before anything is posted.</p>
        <button className="btn full" onClick={() => pick(true)}>Allow</button>
        <button className="btn line full" style={{ marginTop: 8 }} onClick={() => pick(false)}>Don't use AI, keep my own words</button>
        <p className="note center" style={{ marginTop: 10 }}>You can change this in My profile. <a href={sitePage("privacy")} target="_blank" rel="noreferrer">Privacy policy</a></p>
      </div>
    </div>
  );
}

/** For My profile. */
export function AiSetting() {
  const [on, setOn] = useState(aiChoice() === "yes");
  return (
    <div className="card">
      <label className="row" style={{ fontSize: 15 }}>
        <input type="checkbox" checked={on} onChange={(e) => { setOn(e.target.checked); setAiChoice(e.target.checked ? "yes" : "no"); }} />
        <span className="grow">Let AI write up what I say<br /><span className="meta">Sends your words to Claude, made by Anthropic. Off means your own words are used.</span></span>
      </label>
    </div>
  );
}
