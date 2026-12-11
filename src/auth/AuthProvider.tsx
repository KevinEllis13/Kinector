import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { wordsFor } from "../lib/words";
import { useQueryClient } from "@tanstack/react-query";
import { api, type Me } from "../data";

interface AuthState {
  me: Me | null;
  loading: boolean;
  setMe: (me: Me | null) => void;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const qc = useQueryClient();

  useEffect(() => {
    api.currentUser().then(setMe).catch(() => setMe(null)).finally(() => setLoading(false));
  }, []);

  const signOut = useCallback(async () => {
    await api.signOut();
    qc.clear();
    // Start the next person on Home, not wherever this person left off.
    history.replaceState(null, "", location.pathname + location.search);
    setMe(null);
  }, [qc]);

  return <Ctx.Provider value={{ me, loading, setMe, signOut }}>{children}</Ctx.Provider>;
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

export function useMe(): Me {
  const { me } = useAuth();
  if (!me) throw new Error("Not signed in");
  return me;
}
