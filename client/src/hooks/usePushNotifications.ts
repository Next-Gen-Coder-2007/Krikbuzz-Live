import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client.ts";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export function usePushNotifications() {
  const supported =
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;

  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supported) return;
    let active = true;
    navigator.serviceWorker
      .getRegistration("/sw.js")
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => {
        if (active && sub) setSubscribed(true);
      })
      .catch(() => {
        // Ignore registration check errors
      });
    return () => {
      active = false;
    };
  }, [supported]);

  const toggle = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    if (!supported) {
      return { ok: false, message: "Web Push notifications are not supported in this browser." };
    }
    if (busy) return { ok: false, message: "Please wait..." };

    setBusy(true);
    try {
      const reg =
        (await navigator.serviceWorker.getRegistration("/sw.js")) ??
        (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;

      const existing = await reg.pushManager.getSubscription();
      if (existing && subscribed) {
        await api.delete("/push/unsubscribe", {
          data: { endpoint: existing.endpoint },
        });
        await existing.unsubscribe();
        setSubscribed(false);
        return { ok: true, message: "Wicket push alerts turned off." };
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        return { ok: false, message: "Notification permission was denied." };
      }

      const { data } = await api.get<{ publicKey: string }>("/push/public-key");
      const sub =
        existing ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(data.publicKey) as BufferSource,
        }));

      await api.post("/push/subscribe", { subscription: sub.toJSON() });
      setSubscribed(true);
      return { ok: true, message: "Wicket push alerts enabled!" };
    } catch {
      return { ok: false, message: "Could not update push notification settings." };
    } finally {
      setBusy(false);
    }
  }, [supported, busy, subscribed]);

  return { supported, subscribed, busy, toggle };
}
