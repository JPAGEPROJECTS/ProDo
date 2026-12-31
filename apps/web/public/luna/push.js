// Reminders by web push. The dates and texts are computed here (same rules as notify/Reminders.kt);
// the server only sends each one when it is due.
import { analyze, isMinor, toIso, todayDay, HORMONAL, MAY_STOP_BLEEDING } from "/luna/engine.js";
import {
  getState, getEnded, getVapidKey, getPushSettings, setPushSettings, callFunction, subscribe, isSignedIn,
  shares, sharedView, getPref,
} from "/luna/data.js";

const DAYS = 60;
const DEFAULTS = { period: true, fertile: false, log: false, pill: false, discreet: true, at: "09:00", pillAt: "21:00" };

export const supported = () =>
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
/** iPhone only offers notifications to the app added to the home screen. */
export const needsInstall = () => {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios && !(matchMedia("(display-mode: standalone)").matches || navigator.standalone === true);
};
export const settings = () => ({ ...DEFAULTS, ...getPushSettings() });

function when(day, time) {
  const [y, m, d] = toIso(day).split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, min);
}

export function plan(state, options, today = todayDay(), ended = 0, now = new Date()) {
  const items = [];
  // Someone who only accompanies has no cycle of their own to be reminded of.
  if (!state.profile.onboarded || state.profile.companion) return items;
  const minor = isMinor(state.profile);
  const method = state.profile.method;
  const add = (day, time, tag, title, body) => {
    const at = when(day, time);
    if (at <= now) return;
    items.push({
      at: at.toISOString(), tag,
      title: options.discreet ? "Luna" : title,
      body: options.discreet ? "Tienes un recordatorio." : body,
    });
  };
  for (let day = today; day < today + DAYS; day++) {
    const log = state.logs[toIso(day)];
    if (options.period || options.fertile) {
      const a = analyze(state, day, ended);
      if (options.period) {
        if (a.late > 0) {
          // Missing bleeding is expected with some methods: do not alarm her.
          if (!MAY_STOP_BLEEDING.has(method) && (a.late === 1 || a.late === 8)) {
            add(day, options.at, "period", "Tu periodo se retrasa",
              `Lleva ${a.late === 1 ? "1 día" : `${a.late} días`} de retraso según la estimación. Si ya llegó, regístralo.`);
          }
        } else if (a.daysToPeriod === 2) {
          add(day, options.at, "period", "Tu periodo se acerca", "Se estima que empieza en 2 días.");
        } else if (a.nextPeriodDay === day) {
          add(day, options.at, "period", "Periodo esperado hoy", "Según la estimación, tu periodo puede empezar hoy.");
        }
      }
      if (options.fertile && !minor && !HORMONAL.has(method) && a.fertile?.start === day) {
        add(day, options.at, "fertile", "Ventana fértil",
          "Hoy empieza tu ventana fértil estimada. Es una estimación, no un método anticonceptivo.");
      }
    }
    if (options.log && !log) add(day, options.at, "log", "Registro del día", "¿Cómo te sientes hoy? Anótalo en un momento.");
    if (options.pill && !log?.pill_taken) add(day, options.pillAt, "pill", "Tu pastilla", "Es hora de tomar tu pastilla.");
  }
  return items.slice(0, 300);
}

/** Reminders for someone who accompanies, from what is shared with them. Late periods are not announced. */
export function planPartner(view, options, today = todayDay(), now = new Date()) {
  const items = [];
  if (!view.perms.cycle) return items;
  const add = (day, tag, title, body) => {
    const at = when(day, options.at);
    if (at <= now) return;
    items.push({
      at: at.toISOString(), tag,
      title: options.discreet ? "Luna" : title,
      body: options.discreet ? "Tienes un recordatorio." : body,
    });
  };
  const name = view.ownerName || "Tu pareja";
  for (let day = today; day < today + DAYS; day++) {
    const a = analyze(view.state, day);
    if (options.period && a.late <= 0) {
      if (a.daysToPeriod === 2) add(day, "period", `La regla de ${name} se acerca`, "Se estima que empieza en 2 días.");
      else if (a.nextPeriodDay === day) add(day, "period", `La regla de ${name} puede empezar hoy`, "Es una estimación. Un detalle ayuda.");
    }
    if (options.fertile && view.perms.fertile && a.fertile?.start === day) {
      add(day, "fertile", `Días fértiles de ${name}`, "Hoy empieza su ventana fértil estimada. No sirve como anticonceptivo.");
    }
  }
  return items.slice(0, 300);
}

async function partnerItems() {
  const list = (await shares()).filter((s) => !s.mine && s.accepted);
  const share = list.find((s) => s.id === getPref("watching")) ?? list[0];
  if (!share) return [];
  const view = await sharedView(share.id);
  // Fertile days are never announced to someone known to be a minor.
  if (isMinor(getState().profile)) view.perms.fertile = false;
  view.state.profile = { name: "", cycle_length: 28, period_length: 5, luteal_length: 14, goal: "track", method: "none", ...view.state.profile };
  return planPartner(view, settings());
}

async function current() {
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

const keyBytes = (text) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

let sent = "";
async function upload(subscription) {
  const { endpoint, keys } = subscription.toJSON();
  const items = getState().profile.companion ? await partnerItems() : plan(getState(), settings(), todayDay(), getEnded());
  const signature = endpoint + JSON.stringify(items);
  if (signature === sent) return;
  await callFunction("save_subscription", { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth });
  await callFunction("set_reminders", { p_endpoint: endpoint, p_items: items });
  sent = signature;
}

/** Whether this device is receiving reminders. */
export async function isOn() {
  return supported() && Notification.permission === "granted" && Boolean(getPushSettings()) && Boolean(await current());
}

/** Must run from a tap: iPhone only asks for permission then. Null = ok. */
export async function enable() {
  try {
    if (!supported()) return "Este navegador no admite notificaciones.";
    if ((await Notification.requestPermission()) !== "granted") {
      return "Las notificaciones están bloqueadas. Actívalas en los ajustes de tu dispositivo, en Notificaciones, Luna.";
    }
    const vapid = await getVapidKey();
    if (!vapid) return "Las notificaciones no están disponibles en este momento.";
    const registration = await navigator.serviceWorker.ready;
    const subscription = (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapid) }));
    setPushSettings(settings());
    sent = "";
    await upload(subscription);
    return null;
  } catch {
    return "No se pudieron activar. Revisa tu conexión e inténtalo de nuevo.";
  }
}

export async function disable() {
  const subscription = await current();
  setPushSettings(null);
  sent = "";
  // Unsubscribing is enough: the server forgets an address that no longer works.
  await subscription?.unsubscribe();
}

export async function save(patch) {
  setPushSettings({ ...settings(), ...patch });
  await refresh();
}

/** Brings the server's list up to date with the data on this device. */
export async function refresh() {
  if (!isSignedIn() || !(await isOn())) return;
  await upload(await current());
}

export function startReminders() {
  if (!supported()) return;
  let timer;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(() => refresh().catch(() => {}), 2000);
  };
  subscribe(later);
  later();
}
