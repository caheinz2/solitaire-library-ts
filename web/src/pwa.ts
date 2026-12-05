// Registers the offline service worker (src/sw.js) and tracks whether a newer
// build has taken over while this page was open.

// True once a new deploy's worker controls this page. The page keeps running
// the build it loaded; NEW checks this to reload into the new build between
// games instead of mid-game.
let updateReady = false;

export function isUpdateReady(): boolean {
  return updateReady;
}

export function registerServiceWorker(): void {
  // Dev builds have no sw.js. Browsers only expose serviceWorker on HTTPS and
  // localhost, so over plain HTTP the game just runs as a normal page.
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;

  // The first install also fires controllerchange (clients.claim), but that
  // is the build already running, not an update.
  let controlled = sw.controller !== null;
  sw.addEventListener("controllerchange", () => {
    if (controlled) updateReady = true;
    controlled = true;
  });

  window.addEventListener("load", () => {
    sw.register("./sw.js").then(
      (registration) => {
        // Phones keep home-screen apps suspended rather than relaunching them,
        // so also look for a new deploy whenever the app comes back.
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState !== "visible") return;
          registration.update().catch(() => {
            // Offline or the server is unreachable: try again next time.
          });
        });
      },
      (error: unknown) => console.warn("service worker registration failed", error),
    );
  });
}
