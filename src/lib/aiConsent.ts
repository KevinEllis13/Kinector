// Before anything is sent to the AI service, the person has to say yes (once per phone; they can
// change it in My profile). Without a yes, the app uses their own words instead.
const KEY = "kinector-ai-ok";
export type AiChoice = "yes" | "no" | null;

let ask: (() => Promise<boolean>) | null = null;
/** The question sheet registers itself here (see AiConsentHost). */
export const setAiAsker = (fn: typeof ask) => { ask = fn; };

export const aiChoice = (): AiChoice => (localStorage.getItem(KEY) as AiChoice) ?? null;
export function setAiChoice(c: AiChoice) {
  if (c) localStorage.setItem(KEY, c);
  else localStorage.removeItem(KEY);
}

export async function aiAllowed(): Promise<boolean> {
  const c = aiChoice();
  if (c) return c === "yes";
  if (!ask) return false;
  const yes = await ask();
  setAiChoice(yes ? "yes" : "no");
  return yes;
}
