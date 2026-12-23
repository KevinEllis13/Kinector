import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App";
import { AuthProvider } from "./auth/AuthProvider";
import { ToastProvider } from "./components/Toast";
import { AiConsentHost } from "./components/AiConsent";
import { isNativeApp, onAppReturn, startNative } from "./lib/native";
import { listenForTaps, refreshToken } from "./lib/nativePush";
import "./styles.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: true, retry: 1 } },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <App />
          <AiConsentHost />
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);

if (isNativeApp) {
  startNative();
  listenForTaps();
  void refreshToken().catch(() => {});
  onAppReturn(() => void queryClient.invalidateQueries());
}

// Offline support and "Add to Home Screen". Skipped where service workers aren't allowed.
try {
  if (!isNativeApp && "serviceWorker" in navigator && window.isSecureContext) registerSW({
    immediate: true,
    // Phones keep apps open for days: look for a new version whenever the app comes back to the screen,
    // and every 30 minutes. A new version reloads the app by itself (autoUpdate).
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const check = () => { if (navigator.onLine) reg.update().catch(() => {}); };
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
      setInterval(check, 30 * 60 * 1000);
    },
  });
} catch {
  /* not available here */
}
