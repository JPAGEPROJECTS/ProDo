// Service worker de ProDo (PWA web; en el APK no se registra).
//
// Objetivo: que la app abra sin red desde la primera visita.
// - Al instalar guarda el "app shell": la página principal, la página de respaldo sin conexión,
//   el manifiesto, los iconos, los fondos y TODOS los recursos de Next que la página referencia
//   (los lee del propio HTML, así no hace falta un paso extra en el build).
// - Páginas: red primero (con tiempo límite); sin red, la copia guardada; si no hay, /offline.html.
// - /_next/static: caché primero (llevan hash y no cambian). Caché acotada.
// - Archivos de public (iconos, fondos…): stale-while-revalidate.
// - Imágenes de Supabase Storage: caché primero, acotada.
// - Cuando el HTML que llega de la red trae otro build, avisa a las pestañas abiertas
//   ("nueva-version") y guarda en segundo plano los recursos del build nuevo.
// - Notificaciones push y clic en la notificación (no tocar sin probar en el celular).

const VERSION = "v3";
const CACHE_SHELL = `prodo-shell-${VERSION}`;
const CACHE_ESTATICOS = "prodo-estaticos"; // con hash: sobreviven entre versiones
const CACHE_PUBLICOS = `prodo-publicos-${VERSION}`;
const CACHE_IMAGENES = "prodo-imagenes";
const CACHES_VIGENTES = [CACHE_SHELL, CACHE_ESTATICOS, CACHE_PUBLICOS, CACHE_IMAGENES];

const MAX_ESTATICOS = 400;
const MAX_IMAGENES = 150;
const ESPERA_RED_MS = 4000;

const FONDOS = ["amanecer", "bosque", "confeti", "cuadricula", "dunas", "mar", "montanas", "topografico"].map(
  (f) => `/fondos/${f}.svg`,
);
const PUBLICOS = [
  "/manifest.webmanifest",
  "/icono-192.png",
  "/icono-512.png",
  "/icono-maskable-512.png",
  "/apple-touch-icon.png",
  "/badge-72.png",
  ...FONDOS,
];
const OFFLINE = "/offline.html";
const ABRIR = "/abrir"; // destino del widget de iPhone: debe abrir también sin red

// ---------- Utilidades ----------

/** Rutas de /_next/static que aparecen en un HTML o en un payload RSC. */
function recursosDe(html) {
  const encontrados = html.match(/\/_next\/static\/[^"'\s\\)<>]+/g) || [];
  return [...new Set(encontrados.map((u) => u.replace(/&amp;/g, "&")))];
}

/** Id del build de Next ("b":"…" dentro del payload RSC del HTML). */
function buildDe(html) {
  const m = html.match(/\\?"b\\?":\\?"([A-Za-z0-9_-]{6,})\\?"/);
  return m ? m[1] : null;
}

/**
 * Guarda en caché las URLs que falten (de a pocas para no saturar la red). La clave es solo la
 * ruta: Vercel agrega ?dpl=… a los recursos y el nombre ya lleva el hash.
 */
async function guardarFaltantes(nombreCache, urls) {
  const cache = await caches.open(nombreCache);
  const pendientes = [];
  for (const u of urls) {
    const clave = new URL(u, self.location.origin).pathname;
    if (!(await cache.match(clave))) pendientes.push([u, clave]);
  }
  for (let i = 0; i < pendientes.length; i += 6) {
    await Promise.all(
      pendientes.slice(i, i + 6).map(([u, clave]) =>
        fetch(u, { credentials: "same-origin" })
          .then((r) => (r.ok ? cache.put(clave, r) : null))
          .catch(() => null),
      ),
    );
  }
  return pendientes.length;
}

/** Deja la caché con como mucho `max` entradas (borra las más antiguas). */
async function recortar(nombreCache, max) {
  const cache = await caches.open(nombreCache);
  const claves = await cache.keys();
  for (let i = 0; i < claves.length - max; i++) await cache.delete(claves[i]);
}

async function avisarClientes(mensaje) {
  const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  ventanas.forEach((v) => v.postMessage(mensaje));
}

/** Guarda el HTML de la página principal y los recursos que referencia. */
async function guardarShell(respuesta) {
  const html = await respuesta.clone().text();
  const cache = await caches.open(CACHE_SHELL);
  const anterior = await cache.match("/");
  const buildAnterior = anterior ? buildDe(await anterior.text()) : null;
  await cache.put("/", respuesta);
  const build = buildDe(html);
  if (buildAnterior && build && build !== buildAnterior) await avisarClientes({ tipo: "nueva-version", build });
  await guardarFaltantes(CACHE_ESTATICOS, recursosDe(html));
  await recortar(CACHE_ESTATICOS, MAX_ESTATICOS);
}

/** Guarda /abrir y sus recursos ("lo mejor posible"). */
async function guardarAbrir() {
  try {
    const r = await fetch(ABRIR, { cache: "no-store", credentials: "same-origin" });
    if (!r.ok) return;
    const html = await r.clone().text();
    await (await caches.open(CACHE_SHELL)).put(ABRIR, r);
    await guardarFaltantes(CACHE_ESTATICOS, recursosDe(html));
  } catch {
    /* sin red: se guarda en la próxima visita */
  }
}

function conTiempoLimite(promesa, ms) {
  return new Promise((resolver, rechazar) => {
    const t = setTimeout(() => rechazar(new Error("timeout")), ms);
    promesa.then(
      (r) => {
        clearTimeout(t);
        resolver(r);
      },
      (e) => {
        clearTimeout(t);
        rechazar(e);
      },
    );
  });
}

// ---------- Ciclo de vida ----------

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(CACHE_SHELL);
      // La página de respaldo es obligatoria; lo demás es "lo mejor posible"
      await shell.add(OFFLINE).catch(() => null);
      await guardarFaltantes(CACHE_PUBLICOS, PUBLICOS);
      try {
        const r = await fetch("/", { cache: "no-store", credentials: "same-origin" });
        if (r.ok) await guardarShell(r);
      } catch {
        /* sin red al instalar: se completa en la próxima visita */
      }
      await guardarAbrir();
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const claves = await caches.keys();
      // Al pasar de versión, el shell guardado sigue sirviendo hasta tener uno nuevo
      const viejoShell = claves.find((k) => k.startsWith("prodo-shell-") && k !== CACHE_SHELL);
      if (viejoShell) {
        const nuevo = await caches.open(CACHE_SHELL);
        if (!(await nuevo.match("/"))) {
          const r = await (await caches.open(viejoShell)).match("/");
          if (r) await nuevo.put("/", r);
        }
      }
      await Promise.all(
        claves.filter((k) => k.startsWith("prodo-") && !CACHES_VIGENTES.includes(k)).map((k) => caches.delete(k)),
      );
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => null);
      await self.clients.claim();
    })(),
  );
});

// ---------- Mensajes desde la app ----------

self.addEventListener("message", (event) => {
  const datos = event.data || {};
  const responder = (r) => event.ports && event.ports[0] && event.ports[0].postMessage(r);

  if (datos.tipo === "saltar-espera") {
    self.skipWaiting();
    return;
  }

  // "Descargar todo para usar sin conexión": vuelve a bajar la página y guarda los recursos
  // que la app ya cargó (incluye los trozos de código que se cargan al abrir el chat, etc.)
  if (datos.tipo === "precargar") {
    event.waitUntil(
      (async () => {
        let nuevos = 0;
        try {
          const r = await fetch("/", { cache: "no-store", credentials: "same-origin" });
          if (r.ok) await guardarShell(r);
        } catch {
          /* sin red: se guarda lo que se pueda */
        }
        await guardarAbrir();
        const propias = (datos.urls || []).filter((u) => {
          try {
            const url = new URL(u, self.location.origin);
            return url.origin === self.location.origin && url.pathname.startsWith("/_next/static/");
          } catch {
            return false;
          }
        });
        nuevos += await guardarFaltantes(CACHE_ESTATICOS, propias);
        nuevos += await guardarFaltantes(CACHE_PUBLICOS, PUBLICOS);
        await recortar(CACHE_ESTATICOS, MAX_ESTATICOS);
        responder({ ok: true, nuevos });
      })(),
    );
    return;
  }

  if (datos.tipo === "vaciar") {
    event.waitUntil(
      (async () => {
        const claves = await caches.keys();
        await Promise.all(claves.filter((k) => k.startsWith("prodo-")).map((k) => caches.delete(k)));
        responder({ ok: true });
      })(),
    );
  }
});

// ---------- Peticiones ----------

const esStorageSupabase = (url) => /\/storage\/v1\/(object|render\/image)\/public\//.test(url.pathname);

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Imágenes públicas de Supabase Storage (otro origen): caché primero
  if (url.origin !== self.location.origin) {
    if (esStorageSupabase(url)) event.respondWith(cachePrimero(req, CACHE_IMAGENES, MAX_IMAGENES));
    return;
  }

  // Luna (/luna) es otra app con su propio service worker: aquí no se guarda nada suyo
  if (url.pathname === "/luna" || url.pathname.startsWith("/luna/")) return;

  // Nunca: API, MCP, OAuth, descargas (el APK pesa) ni datos de desarrollo
  if (/^\/(api|mcp|oauth|descargas|auth)(\/|$)/.test(url.pathname) || url.pathname.startsWith("/_next/webpack-hmr"))
    return;

  if (req.mode === "navigate") {
    event.respondWith(navegacion(event));
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cachePrimero(req, CACHE_ESTATICOS, MAX_ESTATICOS, url.pathname));
    return;
  }

  // Archivos de public (iconos, fondos, manifiesto)
  if (/\.(png|svg|jpg|jpeg|webp|ico|webmanifest|woff2?)$/i.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(req, CACHE_PUBLICOS, url.pathname));
  }
});

/** Red primero con tiempo límite; sin red, la copia guardada de esa página o la principal. */
async function navegacion(event) {
  const req = event.request;
  const url = new URL(req.url);
  const esPrincipal = url.pathname === "/" || url.pathname === "/index.html";
  try {
    const precargada = await event.preloadResponse;
    const resp = await conTiempoLimite(
      precargada ? Promise.resolve(precargada) : fetch(req),
      ESPERA_RED_MS,
    );
    if (resp.ok && resp.type === "basic") {
      if (esPrincipal) event.waitUntil(guardarShell(resp.clone()));
      else event.waitUntil(caches.open(CACHE_SHELL).then((c) => c.put(url.pathname, resp.clone())));
    }
    return resp;
  } catch {
    const shell = await caches.open(CACHE_SHELL);
    const guardada =
      (!esPrincipal && (await shell.match(url.pathname))) ||
      // La app es una sola página: /tareas/<id> y /grupos/<id> se resuelven con la principal
      (await shell.match("/")) ||
      (await shell.match(OFFLINE));
    return guardada || new Response("Sin conexión", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

async function cachePrimero(req, nombreCache, max, clave) {
  const cache = await caches.open(nombreCache);
  const guardada = await cache.match(clave || req);
  if (guardada) return guardada;
  try {
    const resp = await fetch(req);
    // Las opacas (imágenes de otro origen sin CORS) también sirven para mostrarse
    if (resp.ok || resp.type === "opaque") {
      const copia = resp.clone();
      cache.put(clave || req, copia).then(() => recortar(nombreCache, max)).catch(() => null);
    }
    return resp;
  } catch (e) {
    return Response.error();
  }
}

async function staleWhileRevalidate(req, nombreCache, clave) {
  const cache = await caches.open(nombreCache);
  const guardada = await cache.match(clave);
  const red = fetch(req)
    .then((resp) => {
      if (resp.ok) cache.put(clave, resp.clone()).catch(() => null);
      return resp;
    })
    .catch(() => null);
  if (guardada) return guardada;
  return (await red) || Response.error();
}

// ---------- Notificaciones ----------
self.addEventListener("push", (event) => {
  const datos = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(datos.titulo || "Nueva notificación", {
      body: datos.cuerpo || "",
      icon: "/icono-192.png",
      badge: "/badge-72.png",
      data: { url: datos.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data.url;
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((ventanas) => {
      const abierta = ventanas.find((v) => "focus" in v);
      if (abierta) {
        abierta.navigate(url);
        return abierta.focus();
      }
      return clients.openWindow(url);
    }),
  );
});
