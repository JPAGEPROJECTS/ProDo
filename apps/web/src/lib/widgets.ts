"use client";
// Widgets de Android (solo en el APK). La app arma un resumen desde la caché de TanStack Query y lo
// guarda en el equipo con el plugin local ProdoWidgets (android/.../widgets/WidgetsPlugin.java).
// Los widgets solo leen ese resumen y abren la app con com.prodo.app://abrir?... (ver useEnlacesWidgets).
import { App as AppNativa } from "@capacitor/app";
import { diaLocal, textoPlano, type Bloque, type Grupo, type TareaConEtiquetas } from "@prodo/core";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { leerAcento } from "./acento";
import { EVENTO_COMPLETAR } from "./alarmas";
import { EVENTO_APARIENCIA, leerApariencia, temaDeNoche, temaOscuro, type IdTema } from "./apariencia";
import { useAccion, type TareaDetalle } from "./datos";
import { esNativo } from "./plataforma";
import { leerConfig } from "./config";
import { navegar } from "./ruta";
import { supabase } from "./supabase";
import { ProdoWidgets } from "./widgetsPlugin";

const MAX_HOY = 50;
const MAX_POR_GRUPO = 25;
const MAX_GRUPOS = 40;
// Contenido para el widget "Tarea"
const MAX_DETALLES = 300;
const MAX_BLOQUES = 60;
const MAX_TEXTO = 500;

/** Evento que abre la hoja de tarea nueva (lo escucha ListaTareas). */
export const EVENTO_NUEVA_TAREA = "prodo:nueva-tarea";

interface TareaWidget {
  id: string;
  titulo: string;
  fecha: string;
  vencida: boolean;
}

const hora = (d: Date) => d.toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" });

/** Fecha corta para el widget: "Hoy", "3:00 p. m.", "Ayer", "Mañana", "mié 16 dic". */
function fechaCorta(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const finDia = d.getHours() === 23 && d.getMinutes() >= 59;
  const dia = (n: number) => {
    const x = new Date();
    x.setDate(x.getDate() + n);
    return x.toDateString();
  };
  if (d.toDateString() === dia(0)) return finDia ? "Hoy" : hora(d);
  if (d.toDateString() === dia(-1)) return "Ayer";
  if (d.toDateString() === dia(1)) return finDia ? "Mañana" : `Mañana ${hora(d)}`;
  return d.toLocaleDateString("es", { weekday: "short", day: "numeric", month: "short" });
}

function aWidget(t: TareaConEtiquetas, ahora: Date): TareaWidget {
  return {
    id: t.id,
    titulo: t.titulo,
    fecha: fechaCorta(t.fecha_limite),
    vencida: Boolean(t.fecha_limite && new Date(t.fecha_limite) < ahora),
  };
}

/** Pendientes ordenadas: primero las vencidas, luego por fecha, al final las sin fecha. */
function ordenar(l: TareaConEtiquetas[]) {
  return l
    .filter((t) => !t.completada)
    .sort((a, b) => {
      const fa = a.fecha_limite ? Date.parse(a.fecha_limite) : Infinity;
      const fb = b.fecha_limite ? Date.parse(b.fecha_limite) : Infinity;
      return fa - fb;
    });
}

/** Las tareas que hay en la caché con su contenido (widget "Tarea"): primero las pendientes. */
function detalles(qc: QueryClient, ahora: Date) {
  const tareas = new Map<string, TareaConEtiquetas>();
  const bloques = new Map<string, Bloque[]>();
  const roles = new Map<string, TareaDetalle["rol"]>();
  const anotar = (t: TareaConEtiquetas) => {
    const previa = tareas.get(t.id);
    if (!previa || t.actualizado_en >= previa.actualizado_en) tareas.set(t.id, t);
  };
  for (const [, l] of qc.getQueriesData<TareaConEtiquetas[]>({ queryKey: ["tareas"] })) l?.forEach(anotar);
  for (const [, t] of qc.getQueriesData<TareaDetalle>({ queryKey: ["tarea"] })) {
    if (!t) continue;
    anotar(t);
    bloques.set(t.id, t.bloques);
    roles.set(t.id, t.rol);
  }
  const listas = new Map((qc.getQueryData<Grupo[]>(["grupos"]) ?? []).map((g) => [g.id, g.nombre]));
  const todas = [...tareas.values()];
  return [...ordenar(todas), ...todas.filter((t) => t.completada)].slice(0, MAX_DETALLES).map((t) => ({
    ...aWidget(t, ahora),
    lista: (t.grupo_id && listas.get(t.grupo_id)) || "",
    completada: t.completada,
    editable: roles.get(t.id) !== "lector",
    bloques: bloques.has(t.id)
      ? [...bloques.get(t.id)!]
          .sort((a, b) => a.posicion - b.posicion)
          .slice(0, MAX_BLOQUES)
          .map(({ id, tipo, contenido, marcado, nivel }) => ({
            id,
            tipo,
            contenido: textoPlano(contenido).slice(0, MAX_TEXTO),
            marcado,
            nivel,
          }))
      : null,
  }));
}

/** Color de una variable CSS del tema, en el formato #AARRGGBB que entiende Android. */
function colorAndroid(el: HTMLElement, variable: string) {
  // Sin transición: con "Reducir movimiento" se leería el color anterior
  el.style.setProperty("transition", "none", "important");
  el.style.color = `var(${variable})`;
  const [r, g, b, a = 1] = (getComputedStyle(el).color.match(/[\d.]+/g) ?? []).map(Number);
  return "#" + [a * 255, r, g, b].map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");
}

/** Colores de un elemento con las variables del tema aplicadas. */
function paleta(el: HTMLElement) {
  return {
    superficie: colorAndroid(el, "--surface"),
    superficie2: colorAndroid(el, "--surface-2"),
    linea: colorAndroid(el, "--line"),
    texto: colorAndroid(el, "--text"),
    texto2: colorAndroid(el, "--text-2"),
    tenue: colorAndroid(el, "--muted"),
    acento: colorAndroid(el, "--accent"),
    acentoTinta: colorAndroid(el, "--accent-ink"),
    acentoTexto: colorAndroid(el, "--accent-text"),
    vencida: colorAndroid(el, "--overdue"),
    casillaBorde: colorAndroid(el, "--casilla-borde"),
    casillaFondo: colorAndroid(el, "--casilla-fondo"),
  };
}

/** Paleta de un tema que no es el que se ve (como las miniaturas de Ajustes). */
function paletaDe(id: IdTema) {
  const marcar = (e: HTMLElement, tema: string, oscuro: boolean) => {
    e.setAttribute("data-tema", tema);
    e.setAttribute("data-acento", leerAcento());
    e.classList.toggle("dark", oscuro);
  };
  // La base trae el acento del modo; dentro, el tema cambia los neutros
  const base = document.body.appendChild(document.createElement("i"));
  marcar(base, temaOscuro(id) ? "oscuro" : "claro", temaOscuro(id));
  const el = base.appendChild(document.createElement("i"));
  marcar(el, id, temaOscuro(id));
  const colores = paleta(el);
  base.remove();
  return colores;
}

/**
 * Tema y acento de la app. Con "Sistema" van las dos paletas para que el widget siga al teléfono.
 * Con "Oscuro de noche" va además el horario y su paleta; el widget elige según la hora.
 */
function temaWidget() {
  const a = leerApariencia();
  if (a.noche) {
    // Desde la elección guardada: lo que se ve ahora puede ser ya el tema de noche
    const base = a.tema === "sistema" ? { ...paletaDe(a.temaClaro), noche: paletaDe(a.temaOscuro) } : paletaDe(a.tema);
    return { ...base, horario: { desde: a.nocheDesde, hasta: a.nocheHasta, paleta: paletaDe(temaDeNoche(a)) } };
  }
  if (a.tema === "sistema") return { ...paletaDe(a.temaClaro), noche: paletaDe(a.temaOscuro) };
  const el = document.body.appendChild(document.createElement("i"));
  const colores = paleta(el);
  el.remove();
  return colores;
}

function armarResumen(qc: QueryClient) {
  const ahora = new Date();
  const hoy = ordenar(qc.getQueryData<TareaConEtiquetas[]>(["tareas", "v:hoy"]) ?? []);
  const vencidas = hoy.filter((t) => t.fecha_limite && new Date(t.fecha_limite) < ahora).length;
  const grupos = (qc.getQueryData<Grupo[]>(["grupos"]) ?? [])
    .filter((g) => !g.archivado)
    .slice(0, MAX_GRUPOS)
    .map((g) => ({
      id: g.id,
      nombre: g.nombre,
      tareas: ordenar(qc.getQueryData<TareaConEtiquetas[]>(["tareas", `g:${g.id}`]) ?? [])
        .slice(0, MAX_POR_GRUPO)
        .map((t) => aWidget(t, ahora)),
    }));
  return {
    dia: diaLocal(),
    actualizado: ahora.toISOString(),
    hoy: hoy.slice(0, MAX_HOY).map((t) => aWidget(t, ahora)),
    conteo: { hoy: hoy.length - vencidas, vencidas },
    grupos,
    detalles: detalles(qc, ahora),
    tema: temaWidget(),
  };
}

let ultimo = "";

type Accion = ReturnType<typeof useAccion>;

interface Marca {
  tarea: string;
  marcado: boolean;
  ts: number;
  enviado: boolean;
}

/** Casillas marcadas desde el widget: se envían (si el widget no pudo) y se reflejan en la caché. */
async function aplicarMarcas(qc: QueryClient, accion: Accion) {
  const { marcas } = await ProdoWidgets.pendientes();
  for (const [bloque, m] of Object.entries(JSON.parse(marcas) as Record<string, Marca>)) {
    try {
      if (!m.enviado) await accion("marcar_checkbox", { id: bloque, marcado: m.marcado });
      qc.setQueryData<TareaDetalle>(["tarea", m.tarea], (t) =>
        t && { ...t, bloques: t.bloques.map((b) => (b.id === bloque ? { ...b, marcado: m.marcado } : b)) },
      );
    } catch (e) {
      // Sin permiso o borrada: se descarta. Cualquier otro error se reintenta la próxima vez
      if (!(e instanceof Error && e.message.includes("No encontré"))) continue;
    }
    await ProdoWidgets.confirmar({ bloque, ts: m.ts });
    // Fuerza a redibujar: si se descartó, el widget aún la muestra marcada
    ultimo = "";
    void qc.invalidateQueries({ queryKey: ["tarea", m.tarea] });
  }
}

async function enviarSesion() {
  const config = leerConfig();
  const { data } = await supabase().auth.getSession();
  if (!config || !data.session) return;
  await ProdoWidgets.sesion({
    datos: JSON.stringify({
      url: config.supabaseUrl,
      clave: config.supabaseAnonKey,
      token: data.session.access_token,
      expira: data.session.expires_at,
    }),
  });
}

let enCurso: Promise<void> = Promise.resolve();

async function sincronizar(qc: QueryClient, accion: Accion) {
  try {
    await enviarSesion();
    await aplicarMarcas(qc, accion);
    const r = armarResumen(qc);
    // Sin cambios no se redibujan los widgets ("actualizado" no cuenta)
    const clave = JSON.stringify({ ...r, actualizado: "" });
    if (clave === ultimo) return;
    await ProdoWidgets.guardar({ datos: JSON.stringify(r) });
    ultimo = clave;
  } catch {
    // APK viejo sin el plugin: no pasa nada
  }
}

/** De una en una, para que una marca no se envíe dos veces. */
function enviar(qc: QueryClient, accion: Accion) {
  enCurso = enCurso.then(() => sincronizar(qc, accion));
}

/** Mantiene al día los widgets cuando cambian las tareas, los grupos, Mi día o el tema. */
export function useWidgets() {
  const qc = useQueryClient();
  const accion = useAccion();
  const ref = useRef(accion);
  useEffect(() => {
    ref.current = accion;
  });
  useEffect(() => {
    if (!esNativo()) return;
    ultimo = "";
    const ya = () => enviar(qc, (n, x) => ref.current(n, x));
    let t: ReturnType<typeof setTimeout> | undefined;
    const programar = () => {
      clearTimeout(t);
      t = setTimeout(ya, 1000);
    };
    programar();
    const quitar = qc.getQueryCache().subscribe((e) => {
      const k = e.query.queryKey[0];
      if (k === "tareas" || k === "tarea" || k === "grupos" || k === "mi_dia") programar();
    });
    // Cambiar el horario nocturno fuera de su franja no toca <html>
    window.addEventListener(EVENTO_APARIENCIA, programar);
    const tema = new MutationObserver(programar);
    tema.observe(document.documentElement, { attributeFilter: ["data-tema", "data-acento", "class"] });
    const { data: auth } = supabase().auth.onAuthStateChange((evento) => {
      if (evento === "TOKEN_REFRESHED") programar();
    });
    // Al salir de la app se guarda en el momento; al volver se recogen las casillas del widget
    const pausa = AppNativa.addListener("pause", () => {
      clearTimeout(t);
      ya();
    });
    const vuelta = AppNativa.addListener("resume", programar);
    return () => {
      clearTimeout(t);
      quitar();
      tema.disconnect();
      window.removeEventListener(EVENTO_APARIENCIA, programar);
      auth.subscription.unsubscribe();
      pausa.then((s) => s.remove());
      vuelta.then((s) => s.remove());
    };
  }, [qc]);
}

/** Abre lo que pidió el widget: com.prodo.app://abrir?tarea=<id> | nueva=1[&grupo=<id>] | grupo=<id> | vista=hoy */
function abrirDesdeWidget(url: string) {
  if (!url.startsWith("com.prodo.app://abrir")) return;
  const p = new URL(url).searchParams;
  const tarea = p.get("tarea");
  const grupo = p.get("grupo");
  if (tarea) navegar({ tarea });
  // Botón "Completar" de la alarma a pantalla completa
  if (tarea && p.get("accion") === "completar") {
    setTimeout(() => window.dispatchEvent(new CustomEvent(EVENTO_COMPLETAR, { detail: tarea })), 0);
  }
  else if (grupo) navegar({ grupo });
  else if (p.get("vista") === "hoy" || p.get("nueva")) navegar({ vista: "hoy" });
  if (p.get("nueva")) {
    // Después de navegar, para que la hoja tome el grupo de la ruta nueva
    setTimeout(() => window.dispatchEvent(new CustomEvent(EVENTO_NUEVA_TAREA)), 0);
  }
}

// El enlace con que se abrió la app se atiende una sola vez (Principal se monta de nuevo al reiniciar sesión)
let lanzamientoAtendido = false;

/** Escucha los enlaces de los widgets (con la app abierta y al abrirla desde un widget). */
export function useEnlacesWidgets() {
  useEffect(() => {
    if (!esNativo()) return;
    if (!lanzamientoAtendido) {
      lanzamientoAtendido = true;
      AppNativa.getLaunchUrl()
        .then((r) => r?.url && abrirDesdeWidget(r.url))
        .catch(() => {});
    }
    const sub = AppNativa.addListener("appUrlOpen", ({ url }) => abrirDesdeWidget(url));
    return () => {
      sub.then((s) => s.remove());
    };
  }, []);
}
