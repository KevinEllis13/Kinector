import { supabase } from "../lib/supabase";
import { demoApi } from "./demo";
import { liveApi } from "./live";
import type { Api } from "./types";
import { aiAllowed } from "../lib/aiConsent";

/** The app talks to Supabase when it is configured, and to on-device sample data otherwise. */
export const api: Api = supabase ? withAiConsent(liveApi(supabase)) : demoApi;

/** Nothing goes to the AI service until the person has said yes. */
function withAiConsent(live: Api): Api {
  return { ...live, summarize: async (...a) => ((await aiAllowed()) ? live.summarize(...a) : null) };
}
export * from "./types";
