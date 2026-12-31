// Hash router. Screens return an element; this file decides which one is visible.
import { getState, subscribe, isSignedIn, requestSync, getLastSync } from "/luna/data.js";
import { startGestures } from "/luna/gestures.js";
import { startReminders } from "/luna/push.js";
import { todayDay } from "/luna/engine.js";
import { h, icon, applyAppearance } from "/luna/ui.js";
import { today } from "/luna/screens/today.js";
import { calendar } from "/luna/screens/calendar.js";
import { dayLog } from "/luna/screens/daylog.js";
import { onboarding } from "/luna/screens/onboarding.js";
import { account } from "/luna/screens/account.js";
import { settings } from "/luna/screens/settings.js";
import { insights } from "/luna/screens/insights.js";
import { sharing } from "/luna/screens/sharing.js";
import { partner } from "/luna/screens/partner.js";
import { companionHome, companionCalendar, companionInsights } from "/luna/screens/companion.js";

const TABS = [
  ["hoy", "Hoy", "house", today],
  ["calendario", "Calendario", "calendar", calendar],
  ["analisis", "Análisis", "chart_column", insights],
  ["ajustes", "Ajustes", "settings", settings],
];
/** Tabs of someone who only accompanies: her cycle, never a log of their own. */
const COMPANION_TABS = [
  ["hoy", "Hoy", "house", companionHome],
  ["calendario", "Calendario", "calendar", companionCalendar],
  ["analisis", "Análisis", "chart_column", companionInsights],
  TABS[3],
];
const accompanies = () => getState().profile.companion;
const tabsNow = () => (accompanies() ? COMPANION_TABS : TABS);
/** Screens without forms, safe to redraw when data arrives. */
const LIVE = new Set(["hoy", "calendario", "analisis"]);
/** Allowed while the profile is still being set up. */
const BEFORE_ONBOARDING = new Set(["cuenta", "compartir", "ver"]);

const root = document.getElementById("app");
let screen = null;
let shownKey = null;
let busy = false;
let depth = 0;

function parse() {
  const [name = "", param] = location.hash.replace(/^#\/?/, "").split("/");
  let value = param || undefined;
  try {
    value &&= decodeURIComponent(value);
  } catch {
    value = undefined; // A malformed address falls back to a known screen.
  }
  return { name: name || "hoy", param: value };
}

function resolve() {
  const { name, param } = parse();
  if (!isSignedIn()) return { name: "login", build: account };
  if (!getState().profile.onboarded && !BEFORE_ONBOARDING.has(name)) return { name: "inicio", build: onboarding };
  const tab = tabsNow().find((t) => t[0] === name);
  if (tab) return { name, build: tab[3], tab: true };
  if (name === "dia" && !accompanies() && /^\d{4}-\d{2}-\d{2}$/.test(param ?? "")) return { name, param, build: dayLog };
  if (name === "ver" && param) return { name, param, build: partner };
  if (name === "compartir") return { name, build: sharing };
  if (name === "cuenta") return { name, build: account };
  return { name: "hoy", build: tabsNow()[0][3], tab: true };
}

const keyOf = (r) => `${r.name}/${r.param ?? ""}${r.tab && accompanies() ? "/companion" : ""}`;

const ctx = {
  go(hash) {
    if (location.hash === hash) render(true);
    else location.hash = hash;
  },
  back() {
    if (depth > 0) history.back();
    else ctx.go("#/hoy");
  },
  rerender: () => render(true),
};

function leave() {
  try {
    screen?.onLeave?.();
  } catch (e) {
    console.error(e);
  }
}

function tabBar(active) {
  return h("nav", { class: "tabs", "aria-label": "Secciones" },
    tabsNow().map(([name, text, iconName]) =>
      h("a", { href: `#/${name}`, "aria-current": name === active ? "page" : undefined }, icon(iconName, 24), h("span", null, text))));
}

/** Redraws a screen without forms, if nothing is open on top of it. */
function refresh() {
  // Her screens load from the network by themselves: a local change must not restart them.
  const { name } = resolve();
  if (LIVE.has(name) && !accompanies() && !document.querySelector("dialog[open]")) render(true);
}

/** Day the screen was drawn for: after midnight, "today" buttons must not write yesterday. */
let drawnDay = todayDay();
function checkDay() {
  if (todayDay() !== drawnDay) refresh();
}
setInterval(checkDay, 60000);

function render(force = false) {
  if (busy) return;
  let next = resolve();
  if (!force && keyOf(next) === shownKey) return;
  // Right after signing in, start at Today rather than on the account screen.
  if (shownKey === "login/" && next.name === "cuenta") {
    history.replaceState(history.state, "", "#/hoy");
    next = resolve();
  }
  busy = true;
  try {
    const same = keyOf(next) === shownKey;
    const scroll = same ? root.firstElementChild?.scrollTop ?? 0 : 0;
    leave();
    document.querySelectorAll("dialog").forEach((d) => d.close());
    drawnDay = todayDay();
    screen = next.build(ctx, next.param);
    shownKey = keyOf(next);
    root.replaceChildren(screen, ...(next.tab ? [tabBar(next.name)] : []));
    document.body.classList.toggle("with-tabs", !!next.tab);
    if (root.firstElementChild) root.firstElementChild.scrollTop = scroll;
    // A new screen takes the focus, so screen readers start on it.
    if (!same) {
      screen.tabIndex = -1;
      screen.focus({ preventScroll: true });
    }
  } catch (e) {
    console.error(e);
    screen = null;
    shownKey = null;
    root.replaceChildren(h("main", { class: "page" },
      h("p", { class: "error" }, "No se pudo abrir esta pantalla."),
      h("a", { class: "btn", href: "#/hoy" }, "Ir a Hoy")));
  } finally {
    busy = false;
  }
}

addEventListener("hashchange", (e) => {
  // Tracks whether there is an in-app page to go back to.
  const previous = history.state?.depth;
  // The day arrows go from one day to another with location.replace: same entry, same depth.
  const replaced = [e.oldURL, e.newURL].every((url) => url.includes("#/dia/"));
  if (previous === undefined) history.replaceState({ depth: replaced ? depth : ++depth }, "");
  else depth = previous;
  render();
});
addEventListener("popstate", (e) => {
  depth = e.state?.depth ?? depth;
});

subscribe(() => {
  applyAppearance();
  const next = resolve();
  if (keyOf(next) !== shownKey) render();
  else refresh();
});

addEventListener("pagehide", leave);
addEventListener("online", () => requestSync());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") leave();
  else {
    requestSync();
    // The day may have changed while the app was in the background.
    refresh();
  }
});

// Offline and unsent changes, so she knows nothing was lost.
const banner = h("div", { class: "offline", role: "status", hidden: true });
document.body.append(banner);
let bannerTimer;
function paintBanner() {
  const pending = isSignedIn() ? getState().outbox.length : 0;
  const offline = !navigator.onLine;
  const count = pending === 1 ? "1 cambio sin enviar" : `${pending} cambios sin enviar`;
  const text = [offline ? "Sin conexión" : "", pending ? count : ""].filter(Boolean).join(". ");
  banner.replaceChildren(icon(offline ? "cloud_off" : "cloud", 16), h("span", null, text));
  banner.hidden = !text;
}
/** With a connection, a change normally leaves in a moment: only mention it if it stays. */
function checkBanner() {
  clearTimeout(bannerTimer);
  if (!navigator.onLine || !banner.hidden) paintBanner();
  else bannerTimer = setTimeout(paintBanner, 4000);
}
subscribe(checkBanner);
addEventListener("online", checkBanner);
addEventListener("offline", checkBanner);
// A sync that empties the queue does not notify: look again now and then.
setInterval(() => { if (!banner.hidden) paintBanner(); }, 3000);
checkBanner();

const clock = (ms) => new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
startGestures({
  canBack: () => isSignedIn() && !resolve().tab && !document.querySelector("dialog[open]"),
  back: () => ctx.back(),
  canRefresh: () => isSignedIn() && LIVE.has(resolve().name) && !document.querySelector("dialog[open]"),
  refresh: async () => {
    const ok = await requestSync();
    if (accompanies()) render(true);
    checkBanner();
    if (ok) return `Actualizado a las ${clock(getLastSync())}`;
    return getLastSync() ? `Sin conexión. Última vez: ${clock(getLastSync())}` : "Sin conexión";
  },
});

history.replaceState({ depth: 0 }, "");
applyAppearance();
render(true);
requestSync();
startReminders();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/luna/sw.js", { scope: "/luna" }).catch(() => {});
}
