import { useEffect, useRef, useState } from "react";
import { registerSW } from "virtual:pwa-register";

// How often to re-check for a newly deployed version while the app is open
// and on screen. Short on purpose: an installed PWA can stay open for hours,
// and players should see "a new version is ready" within a couple of minutes
// of a deploy without having to leave the app and come back. Each check
// re-fetches only sw.js (a few KB from GitHub Pages) — no Firestore reads.
const PERIODIC_CHECK_MS = 2 * 60 * 1000; // 2 minutes

// Extra check when the player is actively using the app (any tap), throttled
// so a busy session never checks more than once a minute.
const ACTIVITY_CHECK_MIN_GAP_MS = 60 * 1000; // 1 minute

// Surfaces "a new version is ready" as React state instead of either
// silently swallowing it (registerType: "autoUpdate") or leaving it to the
// browser's own default check, which for an installed PWA only runs on a
// real navigation/reload — something that never happens in a long-lived
// open session. registerType is "prompt" in vite.config.js so onNeedRefresh
// fires here instead of the service worker silently taking over and
// reloading the page out from under whatever the user is doing — with live
// Stripe checkouts in play, a surprise reload mid-flow is worse than a
// stale UI.
//
// When checks run:
//  - every PERIODIC_CHECK_MS while the app is visible (skipped while hidden)
//  - immediately when the app comes back to the foreground / window focus
//  - on a tap, at most once per ACTIVITY_CHECK_MIN_GAP_MS
//  - when the device comes back online
// Checks stop once an update is waiting (the toast is already showing).
//
// Mounted once at the top of AppShell for the app's whole lifetime.
export function useSWUpdate() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const updateSWRef = useRef(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    let updateFound = false;
    let lastCheck = 0;
    let checking = false;
    let cleanup = () => {};

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        updateFound = true;
        setNeedRefresh(true);
      },
      onRegisteredSW(swUrl, registration) {
        if (!registration) return;

        const checkForUpdate = () => {
          if (updateFound || checking) return;
          if (document.visibilityState !== "visible") return;
          if ("onLine" in navigator && !navigator.onLine) return;
          // A new worker is already downloading — let it finish.
          if (registration.installing) return;
          checking = true;
          lastCheck = Date.now();
          registration
            .update()
            .catch(() => {
              // Offline or a flaky network — just try again next tick.
            })
            .finally(() => {
              checking = false;
            });
        };

        const interval = setInterval(checkForUpdate, PERIODIC_CHECK_MS);

        const onVisible = () => {
          if (document.visibilityState === "visible") checkForUpdate();
        };
        const onActivity = () => {
          if (Date.now() - lastCheck >= ACTIVITY_CHECK_MIN_GAP_MS) checkForUpdate();
        };

        document.addEventListener("visibilitychange", onVisible);
        // Covers desktop tab-switching too — visibilitychange doesn't fire
        // consistently for that on every platform, window focus does.
        window.addEventListener("focus", checkForUpdate);
        window.addEventListener("online", checkForUpdate);
        // Passive + capture so it never interferes with any tap handler.
        document.addEventListener("pointerdown", onActivity, { capture: true, passive: true });

        cleanup = () => {
          clearInterval(interval);
          document.removeEventListener("visibilitychange", onVisible);
          window.removeEventListener("focus", checkForUpdate);
          window.removeEventListener("online", checkForUpdate);
          document.removeEventListener("pointerdown", onActivity, { capture: true });
        };
      },
    });

    updateSWRef.current = updateSW;
    return () => cleanup();
  }, []);

  // Calling the stored updateSW with `true` tells the waiting worker to
  // skip-waiting and take over, then reloads once it's in control — the
  // one moment this hook forces a reload, and only because the user
  // tapped the toast themselves.
  const refreshNow = () => {
    updateSWRef.current?.(true);
  };

  return { needRefresh, refreshNow };
}
