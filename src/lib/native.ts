// The iPhone app is this same app inside a native shell (Capacitor). These are the few places it differs.
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";

/** True inside the App Store app, false on the web. */
export const isNativeApp = Capacitor.isNativePlatform();

/** Public pages (privacy, terms, support) live on the website; the app opens them in Safari. */
const SITE = (import.meta.env.VITE_SITE_URL as string | undefined) ?? "https://kinector.netlify.app";
export const sitePage = (path: "privacy" | "terms" | "support") => (isNativeApp ? `${SITE}/${path}/` : `/${path}/`);

/** White clock and battery over the blue bar, and drop the launch screen once the app has drawn. */
export function startNative() {
  if (!isNativeApp) return;
  document.documentElement.classList.add("native");
  void StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  requestAnimationFrame(() => void SplashScreen.hide().catch(() => {}));
}

/** Runs when the person comes back to the app. */
export function onAppReturn(cb: () => void) {
  if (!isNativeApp) return;
  void App.addListener("appStateChange", ({ isActive }) => { if (isActive) cb(); });
}
