// Local state, account, sync and sharing. Mirrors data/Model.kt and data/Sync.kt of the Android app.
// Every storage key starts with "luna-web:" because ProDo shares this origin.
import { ageOf, todayDay, toIso } from "./engine.js";

const KEY = { state: "luna-web:state", session: "luna-web:session", config: "luna-web:config", ended: "luna-web:ended", synced: "luna-web:synced", push: "luna-web:push" };
const PREF = "luna-web:pref:";
const OFFLINE = "Sin conexión. Inténtalo de nuevo.";
const SIGNED_OUT = "Inicia sesión para usar esta función.";
const FAILED = "No se pudo completar. Inténtalo de nuevo.";
const EXPIRED = "Tu sesión venció. Vuelve a entrar.";
const REVOKED = "Esa persona ya no comparte contigo.";

export const Catalog = {
  FLOW: ["Sin sangrado", "Manchado", "Ligero", "Medio", "Abundante"],
  PAIN: ["Sin dolor", "Leve", "Moderado", "Fuerte"],
  MOODS: { happy: "Feliz", calm: "Tranquila", sensitive: "Sensible", sad: "Triste", anxious: "Ansiosa", irritable: "Irritable", tired: "Cansada", energetic: "Con energía" },
  SYMPTOMS: { cramps: "Cólicos", headache: "Dolor de cabeza", backache: "Dolor de espalda", breast: "Senos sensibles", bloating: "Hinchazón", acne: "Acné", nausea: "Náuseas", fatigue: "Fatiga", cravings: "Antojos", insomnia: "Insomnio", dizziness: "Mareo", diarrhea: "Diarrea", constipation: "Estreñimiento", discharge: "Flujo inusual", itching: "Picazón" },
  MUCUS: { dry: "Seco", sticky: "Pegajoso", creamy: "Cremoso", watery: "Acuoso", eggwhite: "Clara de huevo" },
  TEST: { negative: "Negativo", positive: "Positivo" },
  PROTECTION: { condom: "Con condón", other: "Otro método", none: "Sin protección" },
  METHODS: { none: "Ninguno", condom: "Condón", pill: "Pastilla", injection: "Inyección", implant: "Implante", patch: "Parche o anillo", iud_hormonal: "DIU hormonal", iud_copper: "DIU de cobre" },
  GOALS: { track: "Seguir mi ciclo", avoid: "Cuidarme de un embarazo" },
};

const defaultProfile = () => ({
  name: "", birth_date: null, cycle_length: 28, period_length: 5, luteal_length: 14,
  goal: "track", method: "none", onboarded: false, companion: false,
});
const emptyState = () => ({ profile: defaultProfile(), logs: {}, intimacies: [], outbox: [] });
export const emptyLog = (iso) => ({
  day: iso, flow: 0, pain: 0, moods: [], symptoms: [], mucus: null, bbt: null,
  lh_test: null, pregnancy_test: null, pill_taken: false, note: "",
});

// Rows as the database takes them: known columns only (no user_id nor updated_at).
const pickColumns = (template, row) =>
  Object.fromEntries(Object.keys(template).map((k) => [k, row?.[k] ?? template[k]]));
const profileRow = (row) => pickColumns(defaultProfile(), row);
const logRow = (row) => {
  const out = pickColumns(emptyLog(row.day), row);
  out.moods = [...out.moods].sort();
  out.symptoms = [...out.symptoms].sort();
  return out;
};
const intimacyRow = (row) => pickColumns({ id: "", day: "", protection: "condom", emergency_pill: false, note: "" }, row);
const isEmptyLog = (log) => JSON.stringify(logRow(log)) === JSON.stringify(emptyLog(log.day));

// Storage ---------------------------------------------------------------------

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
function write(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the data still lives in memory and in the account.
  }
}

let state = { ...emptyState(), ...read(KEY.state) };
let session = read(KEY.session) ?? {};
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

function commit(next) {
  state = next;
  write(KEY.state, state);
  notify();
}
function setSession(next) {
  session = next;
  write(KEY.session, session);
}

// Another tab changed something.
globalThis.addEventListener?.("storage", (e) => {
  if (e.key !== null && e.key !== KEY.state && e.key !== KEY.session) return;
  state = { ...emptyState(), ...read(KEY.state) };
  session = read(KEY.session) ?? {};
  notify();
});

export const getState = () => state;
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const getLog = (iso) => structuredClone(state.logs[iso] ?? emptyLog(iso));

/** Applies pending operations on top of a state, keeping them queued. */
function replay(base, pending) {
  let { profile, logs, intimacies } = base;
  for (const op of pending) {
    if (op.table === "profiles") profile = profileRow(op.row);
    else if (op.table === "day_logs") {
      logs = { ...logs };
      if (op.delete) delete logs[op.row.day];
      else logs[op.row.day] = logRow(op.row);
    } else {
      intimacies = intimacies.filter((i) => i.id !== op.row.id);
      if (!op.delete) intimacies = [...intimacies, intimacyRow(op.row)].sort((a, b) => a.day.localeCompare(b.day));
    }
  }
  return { profile, logs, intimacies, outbox: pending };
}

function apply(op) {
  // Signed out (even from another tab): a late draft must not reach the next account.
  if (!session.email) return;
  commit(replay(state, [...state.outbox, op]));
  requestSync();
}

export function saveProfile(patch) {
  const next = profileRow({ ...state.profile, ...patch });
  // The birth date cannot change once set (the database keeps the old one too).
  if (state.profile.birth_date) next.birth_date = state.profile.birth_date;
  next.name = next.name.slice(0, 200);
  apply({ table: "profiles", row: next, delete: false });
}

export function saveLog(log) {
  const row = logRow(log);
  if (JSON.stringify(getLog(row.day)) === JSON.stringify(row)) return;
  apply({ table: "day_logs", row, delete: isEmptyLog(row) });
}

export function addIntimacy(data) {
  const id = globalThis.crypto.randomUUID();
  apply({ table: "intimacies", row: intimacyRow({ ...data, id }), delete: false });
}

export function removeIntimacy(id) {
  const old = state.intimacies.find((i) => i.id === id);
  if (old) apply({ table: "intimacies", row: old, delete: true });
}

export const getEnded = () => Number(read(KEY.ended)) || 0;
export function setEnded(day) {
  write(KEY.ended, day || null);
  notify();
}
export const getPref = (key) => read(PREF + key) ?? (key === "theme" ? "system" : key === "accent" ? "#B4543A" : null);
export const setPref = (key, value) => write(PREF + key, value);

// HTTP ------------------------------------------------------------------------

class Problem extends Error {}

let config = read(KEY.config);
let configRequest = null;
async function loadConfig() {
  configRequest ??= fetch("/api/luna-config", { cache: "no-store" })
    .then(async (r) => {
      const json = r.ok ? await r.json() : null;
      if (!json?.url || !json?.key) throw new Error("no config");
      config = json;
      write(KEY.config, config);
    })
    .catch((e) => {
      configRequest = null;
      // Offline: the last known configuration is enough.
      if (!config) throw e;
    });
  await configRequest;
  return config;
}

async function call(method, path, body, headers = {}) {
  let response;
  let text;
  try {
    const { url, key } = await loadConfig();
    response = await fetch(url + path, {
      method,
      headers: { apikey: key, "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout?.(20000),
    });
    text = await response.text();
  } catch {
    throw new Problem(OFFLINE);
  }
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // Not JSON (a gateway error page, for instance).
  }
  return { code: response.status, ok: response.ok, json, text };
}

const tokens = (json, email) => ({ email, access: json.access_token, refresh: json.refresh_token });

function expiry(jwt) {
  try {
    return JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp ?? 0;
  } catch {
    return 0;
  }
}

let refreshing = null;
/** [used] is the token that stopped working: it may have been renewed already. */
function refresh(used) {
  refreshing ??= (async () => {
    // Another tab may have rotated the tokens.
    session = read(KEY.session) ?? session;
    if (session.access !== used) return Boolean(session.access);
    const r = await call("POST", "/auth/v1/token?grant_type=refresh_token", { refresh_token: session.refresh });
    // Signed out or in again while this was in flight: that session wins.
    session = read(KEY.session) ?? {};
    if (session.access !== used) return Boolean(session.access);
    if (!r.ok) {
      // A dead session: ask to sign in again, keeping the data.
      if ([400, 401, 403].includes(r.code)) {
        setSession({ email: session.email });
        notify();
      }
      return false;
    }
    setSession(tokens(r.json, session.email));
    return true;
  })().finally(() => (refreshing = null));
  return refreshing;
}

async function rest(method, path, body, extra = {}) {
  if (!session.access) throw new Problem(SIGNED_OUT);
  // A request never goes out with a different account's token than the one it was made for.
  const owner = session.email;
  if (expiry(session.access) - Date.now() / 1000 < 60) await refresh(session.access);
  if (!session.access) throw new Problem(EXPIRED);
  const used = session.access;
  const once = () => {
    if (!session.access || session.email !== owner) throw new Problem(EXPIRED);
    return call(method, `/rest/v1/${path}`, body, {
      Authorization: `Bearer ${session.access}`,
      "Accept-Profile": "luna",
      "Content-Profile": "luna",
      ...extra,
    });
  };
  const first = await once();
  return first.code === 401 && (await refresh(used)) ? once() : first;
}
const rpc = (name, args = {}) => rest("POST", `rpc/${name}`, args);

// Account ---------------------------------------------------------------------

export const isSignedIn = () => Boolean(session.access);
export const getEmail = () => session.email ?? null;

function authError(r, create) {
  const code = r.json?.error_code ?? "";
  if (code === "user_already_exists" || /already registered/i.test(r.text))
    return "Ese correo ya tiene cuenta (puede ser la de ProDo). Toca Entrar con su contraseña.";
  if (code === "invalid_credentials" || r.text.includes("Invalid login")) return "Correo o contraseña incorrectos.";
  if (code === "weak_password" || r.text.includes("Password should")) return "La contraseña es muy débil. Usa al menos 6 caracteres.";
  if (code === "email_address_invalid" || code === "validation_failed") return "Ese correo no es válido.";
  if (code === "email_not_confirmed") return "Ese correo está sin confirmar.";
  if (r.code === 429) return "Demasiados intentos. Espera un momento.";
  return `No se pudo ${create ? "crear la cuenta" : "entrar"} (${r.code}).`;
}

export async function signIn(email, password, create) {
  const address = email.trim();
  try {
    const r = await call("POST", create ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password", { email: address, password });
    if (!r.ok || !r.json?.access_token) return authError(r, create);
    const before = session.email;
    const other = before && before.toLowerCase() !== address.toLowerCase();
    const known = Boolean(before) && !other;
    // Nobody's or another account's leftovers must not be uploaded into this one. No notification
    // yet: a redraw now would lose the error message if the data cannot be loaded.
    if (!known) clearDeviceData(false);
    setSession(tokens(r.json, address));
    // A sync started before this sign-in would report a stale failure.
    await running;
    // Without the account's data the app would treat her as new and overwrite her profile.
    if (!(await requestSync()) && !known) {
      setSession({});
      return "No se pudieron cargar tus datos. Inténtalo de nuevo.";
    }
    notify();
    return null;
  } catch (e) {
    return e instanceof Problem ? e.message : FAILED;
  }
}

/** Milliseconds of the last complete sync on this device, or 0. */
export const getLastSync = () => Number(read(KEY.synced)) || 0;

/** Stops this device's notifications. Unsubscribing also works offline or with a dead session. */
async function dropPush() {
  const registration = await globalThis.navigator?.serviceWorker?.getRegistration("/luna");
  const subscription = await registration?.pushManager?.getSubscription();
  await subscription?.unsubscribe();
}

function clearDeviceData(tell = true) {
  dropPush().catch(() => {});
  write(KEY.push, null);
  write(KEY.synced, null);
  write(KEY.ended, null);
  state = emptyState();
  write(KEY.state, state);
  if (tell) notify();
}

/** Ends this session and removes the data from the device. Changes not yet sent are lost. */
export function signOut() {
  const token = session.access;
  setSession({});
  // This session only; ProDo and other apps stay signed in.
  if (token) call("POST", "/auth/v1/logout?scope=local", {}, { Authorization: `Bearer ${token}` }).catch(() => {});
  clearDeviceData();
}

/** Deletes her Luna data in the cloud and on this device. The account itself stays. */
export async function wipeRemote() {
  try {
    // A sync in flight could upload rows again after the wipe. The queue is kept until it succeeds.
    wiping = true;
    await running;
    expect(await rpc("delete_my_data"));
    clearDeviceData();
    return null;
  } catch (e) {
    return e instanceof Problem ? e.message : FAILED;
  } finally {
    wiping = false;
  }
}

/** VAPID public key of the project, or "" if the server has none. */
export const getVapidKey = async () => (await loadConfig()).vapid ?? "";

/** Reminder settings of this device, or null. Forgotten on sign out. */
export const getPushSettings = () => read(KEY.push);
export const setPushSettings = (value) => write(KEY.push, value);

export async function callFunction(name, args) {
  const r = await rest("POST", `rpc/${name}`, args);
  if (!r.ok) throw new Problem(FAILED);
  return r.json;
}

/** Changes the password of the account (the same one ProDo uses). Null = ok. */
export async function changePassword(password) {
  try {
    if (!session.access) return SIGNED_OUT;
    if (expiry(session.access) - Date.now() / 1000 < 60) await refresh(session.access);
    if (!session.access) return EXPIRED;
    const r = await call("PUT", "/auth/v1/user", { password }, { Authorization: `Bearer ${session.access}` });
    if (r.ok) return null;
    if (r.json?.error_code === "same_password") return "Esa ya es tu contraseña actual.";
    if (r.json?.error_code === "weak_password") return "La contraseña es muy débil. Usa al menos 6 caracteres.";
    if (/reauth/i.test(r.text)) return "Por seguridad, cierra sesión, vuelve a entrar y repite el cambio.";
    return FAILED;
  } catch (e) {
    return e instanceof Problem ? e.message : FAILED;
  }
}

// Sync ------------------------------------------------------------------------

let running = null;
let again = false;
let wiping = false;

/** Sends the queued changes and then brings the server's data. Resolves to false if it could not. */
export function requestSync() {
  if (wiping) return Promise.resolve(false);
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    let ok;
    do {
      again = false;
      ok = await run().catch(() => false);
    } while (ok && again);
    return ok;
  })().finally(() => (running = null));
  return running;
}

async function push(op) {
  const row = op.row;
  if (op.delete) {
    const filter = op.table === "day_logs" ? `day=eq.${encodeURIComponent(row.day)}` : `id=eq.${encodeURIComponent(row.id)}`;
    return rest("DELETE", `${op.table}?${filter}`);
  }
  const key = { profiles: "user_id", day_logs: "user_id,day", intimacies: "user_id,id" }[op.table];
  return rest("POST", `${op.table}?on_conflict=${key}`, [row], { Prefer: "resolution=merge-duplicates,return=minimal" });
}

async function pull(query) {
  const all = [];
  for (;;) {
    const r = await rest("GET", `${query}&limit=1000&offset=${all.length}`);
    if (!r.ok || !Array.isArray(r.json)) throw new Problem(FAILED);
    all.push(...r.json);
    if (r.json.length < 1000) return all;
  }
}

async function run() {
  if (!session.access) return false;
  const owner = session.email;
  while (state.outbox.length) {
    if (!session.access || session.email !== owner) return false;
    const op = state.outbox[0];
    const r = await push(op);
    // Only a row the database itself rejects is dropped; anything else is retried later.
    const code = String(r.json?.code ?? "");
    const rejected = r.code >= 400 && r.code < 500 && (code.startsWith("22") || code.startsWith("23"));
    if (!r.ok && !rejected) return false;
    if (JSON.stringify(state.outbox[0]) === JSON.stringify(op)) {
      state = { ...state, outbox: state.outbox.slice(1) };
      write(KEY.state, state);
    }
  }
  const profiles = await pull("profiles?select=*&order=user_id");
  const logs = await pull("day_logs?select=*&order=day");
  const intimacies = await pull("intimacies?select=*&order=day,id");
  if (!session.access || session.email !== owner) return false;
  const server = {
    // Without a profile in the account, the one being filled in here stays.
    profile: profiles.length ? profileRow(profiles[0]) : state.profile,
    logs: Object.fromEntries(logs.map((l) => [l.day, logRow(l)])),
    // added_by is read only: the queue never sends it back.
    intimacies: intimacies.map((i) => ({ ...intimacyRow(i), ...(i.added_by ? { added_by: i.added_by } : {}) })),
  };
  const next = replay(server, state.outbox);
  write(KEY.synced, Date.now());
  if (JSON.stringify(next) !== JSON.stringify(state)) commit(next);
  return true;
}

// Sharing ---------------------------------------------------------------------

function expect(r) {
  if (r.ok) return r;
  throw new Problem(
    r.code === 401 ? EXPIRED : r.code === 429 ? "Demasiados intentos. Espera un momento." : `No se pudo completar (${r.code}).`,
  );
}

async function guard(block) {
  if (!session.access) throw new Problem(SIGNED_OUT);
  try {
    return await block();
  } catch (e) {
    throw e instanceof Problem ? e : new Problem(FAILED);
  }
}
const message = (promise) => promise.then(() => null, (e) => e.message);

const perms = (o) => ({
  cycle: Boolean(o.cycle), fertile: Boolean(o.fertile), symptoms: Boolean(o.symptoms),
  mood: Boolean(o.mood), intimacy: Boolean(o.intimacy),
  log_day: Boolean(o.log_day), log_intimacy: Boolean(o.log_intimacy),
});

export const createInvite = (chosen) =>
  guard(async () => {
    // The server needs her profile (name and age) before someone else reads it.
    await requestSync();
    const p = perms(chosen);
    const r = expect(await rpc("create_invite", {
      p_cycle: p.cycle, p_fertile: p.fertile, p_symptoms: p.symptoms, p_mood: p.mood, p_intimacy: p.intimacy,
      p_log_day: p.log_day, p_log_intimacy: p.log_intimacy,
    }));
    return { code: r.json.code, expires_at: r.json.expires_at };
  });

export const acceptInvite = (code) =>
  message(guard(async () => {
    // So the other person sees her name.
    await requestSync();
    const answer = expect(await rpc("accept_invite", { p_code: code })).json;
    if (answer === "ok") return;
    if (answer === "own") throw new Problem("Ese código es tuyo. Compártelo con la otra persona.");
    if (answer === "already") throw new Problem("Esa persona ya comparte contigo.");
    if (answer === "limit") throw new Problem("Demasiados intentos. Espera una hora.");
    throw new Problem("Ese código no existe, ya se usó o venció.");
  }));

export const shares = () =>
  guard(async () => {
    const r = expect(await rpc("my_shares"));
    return r.json.map((o) => ({
      id: o.id,
      mine: o.mine,
      accepted: o.accepted,
      otherName: o.accepted ? o.other_name?.trim() || "Sin nombre" : "",
      perms: perms(o),
      code: o.code ?? null,
      expires_at: o.expires_at ?? null,
    }));
  });

/** A change that touched no row means the share is gone or is not hers to change. */
function changed(r) {
  if (!expect(r).json?.length) throw new Problem("Ese acceso ya no existe.");
}
const RETURN_ROWS = { Prefer: "return=representation" };

export const updateShare = (id, chosen) =>
  message(guard(async () =>
    changed(await rest("PATCH", `shares?id=eq.${encodeURIComponent(id)}`, perms(chosen), RETURN_ROWS))));

export const removeShare = (id) =>
  message(guard(async () =>
    changed(await rest("DELETE", `shares?id=eq.${encodeURIComponent(id)}`, undefined, RETURN_ROWS))));

// What a partner may write, and the short messages between both.
const run_ = (name, args) => message(guard(async () => { await callFunction(name, args); }));

export const partnerSaveIntimacy = (share, item) => run_("partner_save_intimacy", {
  p_share: share, p_id: item.id ?? globalThis.crypto.randomUUID(), p_day: item.day,
  p_protection: item.protection, p_emergency: item.emergency_pill,
});
export const partnerDeleteIntimacy = (share, id) => run_("partner_delete_intimacy", { p_share: share, p_id: id });
export const partnerSaveLog = (share, day, log) => run_("partner_save_log", {
  p_share: share, p_day: day, p_flow: log.flow, p_pain: log.pain, p_moods: log.moods,
});
export const sendGesture = (share, text) => message(guard(async () => {
  const r = expect(await rpc("send_gesture", { p_share: share, p_message: text }));
  if (r.json === "limit") throw new Problem("Ya enviaste varios mensajes. Espera un rato.");
}));
export const myGestures = () => guard(async () => expect(await rpc("my_gestures")).json ?? []);
export const seeGestures = () => run_("see_gestures", {});

export const sharedView = (id) =>
  guard(async () => {
    const r = await rpc("shared_view", { share_id: id });
    if (r.json?.code === "P0002") throw Object.assign(new Problem(REVOKED), { revoked: true });
    const o = expect(r).json;
    const profile = { ...defaultProfile(), ...o.state.profile };
    // Her birth date is never sent. The estimates only need to know she is an adult, so a
    // stand-in date is used here; it is never stored nor shown.
    if (o.adult) {
      const today = toIso(todayDay());
      profile.birth_date = `${Number(today.slice(0, 4)) - 30}${today.slice(4)}`.replace(/-02-29$/, "-02-28");
    }
    return {
      ownerName: o.owner_name,
      perms: perms(o.perms),
      state: {
        profile,
        logs: Object.fromEntries(o.state.logs.map((l) => [l.day, { ...emptyLog(l.day), ...l }])),
        intimacies: o.state.intimacies,
        outbox: [],
      },
    };
  });

// Export ----------------------------------------------------------------------

/** Relations are never shown for minors, so they are not exported either. */
const visibleIntimacies = () => ((ageOf(state.profile) ?? 0) < 18 ? [] : state.intimacies);
const sortedLogs = () => Object.values(state.logs).sort((a, b) => a.day.localeCompare(b.day));

export const exportJson = () =>
  JSON.stringify({ profile: state.profile, logs: sortedLogs(), intimacies: visibleIntimacies() }, null, 2);

/** One row per day. The leading BOM makes spreadsheets read the accents. */
export function exportCsv() {
  // Text starting like a formula must not be run by the spreadsheet.
  const cell = (text) => `"${(/^[=+\-@\t\r]/.test(text) ? "'" + text : text).replace(/"/g, '""')}"`;
  const relations = {};
  for (const i of visibleIntimacies()) (relations[i.day] ??= []).push(i);
  const header = ["Fecha", "Sangrado", "Dolor", "Ánimo", "Síntomas", "Flujo cervical", "Temperatura", "Test de ovulación",
    "Test de embarazo", "Pastilla tomada", "Nota", "Relaciones"];
  const days = [...new Set([...Object.keys(state.logs), ...Object.keys(relations)])].sort();
  const names = (codes, map) => codes.map((c) => map[c]).filter(Boolean).join(", ");
  const rows = days.map((day) => {
    const l = getLog(day);
    return [
      day, Catalog.FLOW[l.flow] ?? "", Catalog.PAIN[l.pain] ?? "", names(l.moods, Catalog.MOODS),
      names(l.symptoms, Catalog.SYMPTOMS), Catalog.MUCUS[l.mucus] ?? "", l.bbt?.toString() ?? "",
      Catalog.TEST[l.lh_test] ?? "", Catalog.TEST[l.pregnancy_test] ?? "", l.pill_taken ? "Sí" : "", l.note,
      (relations[day] ?? []).map((i) =>
        (Catalog.PROTECTION[i.protection] ?? i.protection) + (i.emergency_pill ? ", pastilla de emergencia" : "") +
        (i.note.trim() ? `: ${i.note}` : "")).join("; "),
    ];
  });
  return "﻿" + [header, ...rows].map((row) => row.map((v) => cell(String(v))).join(",")).join("\r\n");
}
