// Luna service worker: network first, cached app shell without a connection.
// The cached files are replaced all together, so a deploy never leaves old and new modules mixed. Supabase is never cached.
const CACHE = "luna-web-v6";
const SHELL = [
  "/luna", "/luna/styles.css", "/luna/app.js", "/luna/ui.js", "/luna/icons.js", "/luna/data.js", "/luna/engine.js",
  "/luna/push.js", "/luna/gestures.js", "/luna/charts.js", "/luna/night.js",
  "/luna/charts.css", "/luna/today.css", "/luna/insights.css", "/luna/calendar.css", "/luna/partner.css",
  "/luna/manifest.webmanifest", "/luna/icon-192.png", "/luna/icon-512.png", "/luna/apple-touch-icon.png",
  ...["c", "d", "e"].map((n) => `/luna/screens/${n}.css`),
  ...["today", "calendar", "daylog", "onboarding", "account", "settings", "insights", "sharing", "partner", "companion", "notes", "shared-tools"]
    .map((n) => `/luna/screens/${n}.js`),
];
const CONFIG = "/api/luna-config"; // Public values only.

/** Downloads the whole shell and stores it only if every file arrived. */
async function refreshShell() {
  // Each body is read as it arrives: unread responses can hold every connection and stall the rest.
  const responses = await Promise.all(SHELL.map(async (url) => {
    const r = await fetch(url, { cache: "no-cache" });
    return new Response(await r.blob(), { status: r.status, headers: r.headers });
  }));
  if (!responses.every((r) => r.ok)) throw new Error("incomplete shell");
  const cache = await caches.open(CACHE);
  await Promise.all(responses.map((r, i) => cache.put(SHELL[i], r)));
}

async function keep(key, response) {
  const cache = await caches.open(CACHE);
  await cache.put(key, response);
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(Promise.all([
    refreshShell(),
    fetch(CONFIG).then((r) => (r.ok ? keep(CONFIG, r) : null)).catch(() => {}),
  ]));
});

self.addEventListener("activate", (event) => {
  // Only Luna's own caches: ProDo shares this origin.
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("luna-web-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  const mine = url.pathname === "/luna" || url.pathname.startsWith("/luna/") || url.pathname === CONFIG;
  if (!mine) return;
  const key = request.mode === "navigate" ? "/luna" : url.pathname;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          // Opening the app with a connection refreshes the offline copy as a whole.
          if (request.mode === "navigate") event.waitUntil(refreshShell().catch(() => {}));
          else if (url.pathname === CONFIG) event.waitUntil(keep(CONFIG, response.clone()));
        }
        return response;
      })
      .catch(async () => (await caches.match(key, { cacheName: CACHE })) ?? Response.error()),
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    // A push without readable content still has to show something.
  }
  event.waitUntil(self.registration.showNotification(data.title || "Luna", {
    body: data.body || "Tienes un recordatorio.", tag: data.tag, icon: "/luna/icon-192.png",
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    const open = windows.find((w) => new URL(w.url).pathname === "/luna");
    return open ? open.focus() : self.clients.openWindow("/luna");
  }));
});
