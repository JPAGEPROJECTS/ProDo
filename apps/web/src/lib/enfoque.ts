"use client";
// Modo enfoque (Pomodoro) por tarea. Todo vive en el equipo (localStorage) y funciona sin conexión.
// El tiempo se calcula con marcas de tiempo (finEn), no contando segundos: sigue bien aunque la
// pestaña quede en segundo plano, el teléfono se duerma o se recargue la página.
import { useSyncExternalStore } from "react";
import type { SesionEnfoque } from "./estadisticas";

export type Fase = "trabajo" | "corto" | "largo";

export interface ConfigEnfoque {
  /** Minutos */
  trabajo: number;
  corto: number;
  largo: number;
  /** Sesiones de trabajo antes del descanso largo */
  ciclos: number;
  sonido: boolean;
  /** Empezar solo la siguiente fase al terminar una */
  autoSiguiente: boolean;
}

export interface EstadoEnfoque {
  tareaId: string;
  titulo: string;
  fase: Fase;
  /** Sesiones de trabajo terminadas en esta tanda */
  hechas: number;
  /** Duración total de la fase actual, en ms */
  duracionMs: number;
  /** Epoch en ms en que termina la fase (solo si está corriendo) */
  finEn: number | null;
  /** Lo que queda cuando está en pausa, en ms */
  restanteMs: number;
  /** Vista de enfoque a pantalla completa abierta */
  visible: boolean;
  /** La última fase que terminó (para el mensaje en pantalla) */
  terminada: Fase | null;
}

export const NOMBRE_FASE: Record<Fase, string> = {
  trabajo: "Enfoque",
  corto: "Descanso corto",
  largo: "Descanso largo",
};

const CLAVE_ESTADO = "prodo-enfoque";
const CLAVE_CONFIG = "prodo-enfoque-config";
const CLAVE_SESIONES = "prodo-enfoque-sesiones";
const MAX_SESIONES = 2000;

/** Avisa a useAlarmas (APK) que el temporizador cambió, para programar o quitar la alarma nativa. */
export const EVENTO_ENFOQUE = "prodo:enfoque";

export const CONFIG_INICIAL: ConfigEnfoque = {
  trabajo: 25,
  corto: 5,
  largo: 15,
  ciclos: 4,
  sonido: true,
  autoSiguiente: false,
};

// ---------- Almacén ----------

const oyentes = new Set<() => void>();
let estado: EstadoEnfoque | null = null;
let config: ConfigEnfoque = CONFIG_INICIAL;
let sesiones: SesionEnfoque[] = [];
let cargado = false;

function leerJson<T>(clave: string, porDefecto: T): T {
  try {
    const v = localStorage.getItem(clave);
    return v ? (JSON.parse(v) as T) : porDefecto;
  } catch {
    return porDefecto;
  }
}

function cargar() {
  if (cargado || typeof window === "undefined") return;
  cargado = true;
  estado = leerJson<EstadoEnfoque | null>(CLAVE_ESTADO, null);
  config = { ...CONFIG_INICIAL, ...leerJson<Partial<ConfigEnfoque>>(CLAVE_CONFIG, {}) };
  const s = leerJson<SesionEnfoque[]>(CLAVE_SESIONES, []);
  sesiones = Array.isArray(s) ? s : [];
  // Otra pestaña cambió el temporizador
  window.addEventListener("storage", (e) => {
    if (e.key === CLAVE_ESTADO) estado = leerJson<EstadoEnfoque | null>(CLAVE_ESTADO, null);
    else if (e.key === CLAVE_CONFIG)
      config = { ...CONFIG_INICIAL, ...leerJson<Partial<ConfigEnfoque>>(CLAVE_CONFIG, {}) };
    else if (e.key === CLAVE_SESIONES) sesiones = leerJson<SesionEnfoque[]>(CLAVE_SESIONES, []);
    else return;
    avisar();
  });
}

function avisar() {
  oyentes.forEach((f) => f());
}

function suscribir(f: () => void) {
  cargar();
  oyentes.add(f);
  return () => oyentes.delete(f);
}

function fijarEstado(e: EstadoEnfoque | null) {
  estado = e;
  if (e) localStorage.setItem(CLAVE_ESTADO, JSON.stringify(e));
  else localStorage.removeItem(CLAVE_ESTADO);
  avisar();
  window.dispatchEvent(new Event(EVENTO_ENFOQUE));
}

export function useEstadoEnfoque() {
  return useSyncExternalStore(
    suscribir,
    () => (cargar(), estado),
    () => null,
  );
}

export function useConfigEnfoque() {
  return useSyncExternalStore(
    suscribir,
    () => (cargar(), config),
    () => CONFIG_INICIAL,
  );
}

const SIN_SESIONES: SesionEnfoque[] = [];
export function useSesionesEnfoque() {
  return useSyncExternalStore(
    suscribir,
    () => (cargar(), sesiones),
    () => SIN_SESIONES,
  );
}

/** Lectura directa (para calcular alarmas fuera de React). */
export function estadoEnfoqueActual() {
  cargar();
  return estado;
}

export function guardarConfigEnfoque(c: Partial<ConfigEnfoque>) {
  cargar();
  const limitar = (n: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Math.round(Number(n) || min)));
  const nueva = { ...config, ...c };
  config = {
    ...nueva,
    trabajo: limitar(nueva.trabajo, 1, 180),
    corto: limitar(nueva.corto, 1, 60),
    largo: limitar(nueva.largo, 1, 90),
    ciclos: limitar(nueva.ciclos, 1, 12),
  };
  localStorage.setItem(CLAVE_CONFIG, JSON.stringify(config));
  // Si la fase actual está en pausa sin empezar, toma la nueva duración
  if (estado && !estado.finEn && estado.restanteMs === estado.duracionMs) {
    const ms = config[estado.fase] * 60_000;
    fijarEstado({ ...estado, duracionMs: ms, restanteMs: ms });
  } else avisar();
}

function registrarSesion(tareaId: string, titulo: string, minutos: number, fin = Date.now()) {
  if (minutos < 1) return;
  sesiones = [{ tareaId, titulo, minutos: Math.round(minutos), fin: new Date(fin).toISOString() }, ...sesiones].slice(
    0,
    MAX_SESIONES,
  );
  localStorage.setItem(CLAVE_SESIONES, JSON.stringify(sesiones));
}

// ---------- Tiempo ----------

export function restanteMs(e: EstadoEnfoque, ahora = Date.now()) {
  return e.finEn ? Math.max(0, e.finEn - ahora) : e.restanteMs;
}

export function textoTiempo(ms: number) {
  const s = Math.ceil(ms / 1000);
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function siguienteFase(e: EstadoEnfoque, hechas: number): Fase {
  if (e.fase !== "trabajo") return "trabajo";
  return hechas > 0 && hechas % config.ciclos === 0 ? "largo" : "corto";
}

// ---------- Acciones ----------

/** Abre el enfoque de una tarea. Si ya había uno de otra tarea, lo reemplaza (guardando lo trabajado). */
export function abrirEnfoque(tareaId: string, titulo: string) {
  cargar();
  prepararAudio();
  if (estado && estado.tareaId === tareaId) {
    fijarEstado({ ...estado, titulo, visible: true });
    return;
  }
  if (estado) terminarEnfoque();
  const ms = config.trabajo * 60_000;
  fijarEstado({
    tareaId,
    titulo,
    fase: "trabajo",
    hechas: 0,
    duracionMs: ms,
    finEn: null,
    restanteMs: ms,
    visible: true,
    terminada: null,
  });
}

export function mostrarEnfoque(visible: boolean) {
  if (estado) fijarEstado({ ...estado, visible });
}

export function iniciarEnfoque() {
  if (!estado || estado.finEn) return;
  prepararAudio();
  pedirPermisoNotificaciones();
  fijarEstado({ ...estado, finEn: Date.now() + estado.restanteMs, terminada: null });
}

export function pausarEnfoque() {
  if (!estado?.finEn) return;
  fijarEstado({ ...estado, restanteMs: restanteMs(estado), finEn: null });
}

/** Pasa a la siguiente fase. Si era de trabajo, guarda los minutos ya trabajados. */
export function saltarFase() {
  if (!estado) return;
  const e = estado;
  let hechas = e.hechas;
  if (e.fase === "trabajo") {
    registrarSesion(e.tareaId, e.titulo, (e.duracionMs - restanteMs(e)) / 60_000);
    hechas++;
  }
  pasarA(e, siguienteFase(e, hechas), hechas, false, null);
}

/** Cierra el enfoque. Guarda lo trabajado de la sesión en curso. */
export function terminarEnfoque() {
  if (!estado) return;
  const e = estado;
  if (e.fase === "trabajo") registrarSesion(e.tareaId, e.titulo, (e.duracionMs - restanteMs(e)) / 60_000);
  fijarEstado(null);
}

function pasarA(e: EstadoEnfoque, fase: Fase, hechas: number, correr: boolean, terminada: Fase | null) {
  const ms = config[fase] * 60_000;
  fijarEstado({
    ...e,
    fase,
    hechas,
    duracionMs: ms,
    restanteMs: ms,
    finEn: correr ? Date.now() + ms : null,
    terminada,
  });
}

/**
 * Revisa si la fase en curso ya terminó (al volver a la pestaña, al recargar o cada segundo).
 * Devuelve true si terminó una fase.
 */
export function revisarFin(ahora = Date.now()): boolean {
  cargar();
  const e = estado;
  if (!e?.finEn || e.finEn > ahora) return false;
  let hechas = e.hechas;
  if (e.fase === "trabajo") {
    // Se registra con la hora real de fin, aunque se note tarde (pestaña dormida)
    registrarSesion(e.tareaId, e.titulo, e.duracionMs / 60_000, e.finEn);
    hechas++;
  }
  const fase = siguienteFase(e, hechas);
  // Si pasó mucho rato (más de un minuto) no se encadena: queda en pausa esperando
  const reciente = ahora - e.finEn < 60_000;
  pasarA(e, fase, hechas, config.autoSiguiente && reciente, e.fase);
  avisarFin(e.fase, e.titulo, reciente);
  return true;
}

// ---------- Avisos ----------

function pedirPermisoNotificaciones() {
  try {
    if ("Notification" in window && Notification.permission === "default") {
      void Notification.requestPermission();
    }
  } catch {
    // WebView sin Notification API
  }
}

function avisarFin(fase: Fase, titulo: string, sonar: boolean) {
  const texto =
    fase === "trabajo" ? "Terminó la sesión de enfoque. Toca descansar." : "Terminó el descanso. A seguir.";
  if (sonar && config.sonido) sonarCampana();
  if (sonar && "vibrate" in navigator) navigator.vibrate?.([120, 80, 120]);
  // Notificación del sistema solo si la pestaña no está a la vista (en el APK avisa la alarma nativa)
  if (!sonar || document.visibilityState === "visible") return;
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const opciones: NotificationOptions = { body: titulo, tag: "prodo-enfoque", icon: "/icono-192.png" };
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistration().then((r) => {
        if (r) r.showNotification(texto, opciones).catch(() => {});
        else new Notification(texto, opciones);
      });
    } else new Notification(texto, opciones);
  } catch {
    // Algunos navegadores móviles no permiten new Notification(): no pasa nada
  }
}

let audio: AudioContext | null = null;

/** El navegador solo deja sonar audio si se creó con un toque: se prepara al iniciar. */
function prepararAudio() {
  try {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    audio ??= new AC();
    if (audio.state === "suspended") void audio.resume();
  } catch {
    audio = null;
  }
}

/** Campana suave de dos notas, generada con WebAudio (sin archivos). */
export function sonarCampana() {
  prepararAudio();
  const ctx = audio;
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.02;
  [
    [660, 0],
    [880, 0.28],
  ].forEach(([frecuencia, retraso]) => {
    const osc = ctx.createOscillator();
    const gan = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = frecuencia;
    const t = t0 + retraso;
    gan.gain.setValueAtTime(0.0001, t);
    gan.gain.exponentialRampToValueAtTime(0.18, t + 0.03);
    gan.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    osc.connect(gan).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 1.5);
  });
}

/** Para el APK: la alarma nativa del fin de la fase en curso (si está corriendo). */
export function alarmaDeEnfoque(ahora = Date.now()) {
  const e = estadoEnfoqueActual();
  if (!e?.finEn || e.finEn <= ahora) return null;
  return {
    id: `enfoque:${e.finEn}`,
    tareaId: e.tareaId,
    titulo: e.fase === "trabajo" ? "Terminó la sesión de enfoque" : "Terminó el descanso",
    cuerpo: e.titulo,
    cuando: e.finEn,
  };
}

/** Sesiones guardadas de una tarea (minutos totales). */
export function minutosDeTarea(lista: SesionEnfoque[], tareaId: string) {
  return lista.filter((s) => s.tareaId === tareaId).reduce((s, x) => s + x.minutos, 0);
}
