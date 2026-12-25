// Notifications in the iPhone app, through Apple's push service (the web version uses web push instead).
import { PushNotifications } from "@capacitor/push-notifications";
import { api } from "../data";
import type { PushState } from "./push";

const TOKEN = "kinector-apns-token"; // this phone's token while notifications are on

export async function nativePushState(): Promise<PushState> {
  const { receive } = await PushNotifications.checkPermissions();
  if (receive === "denied") return "blocked";
  return receive === "granted" && localStorage.getItem(TOKEN) ? "on" : "off";
}

/** Ask Apple for this phone's token. */
async function register(): Promise<string> {
  let done: (t: string) => void, fail: (e: Error) => void;
  const token = new Promise<string>((res, rej) => { done = res; fail = rej; });
  const ok = await PushNotifications.addListener("registration", (t) => done(t.value));
  const bad = await PushNotifications.addListener("registrationError", (e) => fail(new Error(`Your iPhone couldn't turn on notifications: ${e.error}`)));
  const timer = setTimeout(() => fail(new Error("Your iPhone didn't answer. Check your connection and try again.")), 15_000);
  try {
    await PushNotifications.register();
    return await token;
  } finally {
    clearTimeout(timer);
    void ok.remove();
    void bad.remove();
  }
}

export async function nativeTurnOn(): Promise<PushState> {
  const { receive } = await PushNotifications.requestPermissions();
  if (receive !== "granted") return receive === "denied" ? "blocked" : "off";
  const token = await register();
  await api.savePhone(token);
  localStorage.setItem(TOKEN, token);
  return "on";
}

export async function nativeTurnOff(): Promise<PushState> {
  const token = localStorage.getItem(TOKEN);
  if (token) await api.removePush(`apns:${token}`);
  localStorage.removeItem(TOKEN);
  return "off";
}

/** At launch: open the right screen when a notification is tapped, and keep the token fresh (Apple can change it). */
export function listenForTaps() {
  void PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
    const url = String(notification.data?.url ?? "");
    if (url.startsWith("#/")) window.location.hash = url;
  });
}
export async function refreshToken() {
  const old = localStorage.getItem(TOKEN);
  if (!old || (await nativePushState()) !== "on") return;
  const token = await register();
  await api.savePhone(token);
  localStorage.setItem(TOKEN, token);
  if (token !== old) await api.removePush(`apns:${old}`);
}
