import { supabase } from "../lib/supabase";
import { demoApi } from "./demo";
import { liveApi } from "./live";
import type { Api } from "./types";

/** The app talks to Supabase when it is configured, and to on-device sample data otherwise. */
export const api: Api = supabase ? liveApi(supabase) : demoApi;
export * from "./types";
