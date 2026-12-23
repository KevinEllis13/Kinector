import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { wordsFor } from "../lib/words";
import { FEATURES, isOn } from "../lib/features";
import { useQueryClient } from "@tanstack/react-query";
import { setAiChoice } from "../lib/aiConsent";
import { turnOff } from "../lib/push";
import { api, type Feature, type Me } from "../data";

interface AuthState {
  me: Me | null;
  loading: boolean;
  setMe: (me: Me | null) => void;
  signOut: () => Promise<void>;
  /** Clear this phone after the account is already gone. */
  signedOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const qc = useQueryClient();

  useEffect(() => {
    api.currentUser().then(setMe).catch(() => setMe(null)).finally(() => setLoading(false));
  }, []);

  const signedOut = useCallback(async () => {
    setAiChoice(null); // the next person on this phone answers for themselves
    qc.clear();
    // Start the next person on Home, not wherever this person left off.
    history.replaceState(null, "", location.pathname + location.search);
    setMe(null);
  }, [qc]);

  const signOut = useCallback(async () => {
    if (api.mode === "live") await turnOff().catch(() => {}); // no more of this person's notifications on this phone
    await api.signOut();
    await signedOut();
  }, [signedOut]);

  return <Ctx.Provider value={{ me, loading, setMe, signOut, signedOut }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}

/** The signed-in person. Only use inside screens that require sign-in. */
/** Everyday words for this kind of team ("students and parents", "athletes and parents"...). */
export function useWords() {
  return wordsFor(useMe().church.type);
}

/** Is this feature turned on for the team? (Settings; everything is on by default.) */
export function useFeature(f: Feature) {
  return isOn(useMe().church, f);
}

/** Every feature switch at once: { chats: true, texts: false, … }. */
export function useFeatures(): Record<Feature, boolean> {
  const { church } = useMe();
  return Object.fromEntries(FEATURES.map((x) => [x.key, isOn(church, x.key)])) as Record<Feature, boolean>;
}

export function useMe(): Me {
  const { me } = useAuth();
  if (!me) throw new Error("Not signed in");
  return me;
}
