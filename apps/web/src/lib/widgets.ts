"use client";
// Widgets de Android (solo en el APK). La app arma un resumen desde la caché de TanStack Query y lo
// guarda en el equipo con el plugin local ProdoWidgets (android/.../widgets/WidgetsPlugin.java).
// Los widgets solo leen ese resumen y abren la app con com.prodo.app://abrir?... (ver useEnlacesWidgets).
import { App as AppNativa } from "@capacitor/app";
import { registerPlugin } from "@capacitor/core";
import { diaLocal, type Bloque, type Grupo, type TareaConEtiquetas } from "@prodo/core";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { EVENTO_COMPLETAR } from "./alarmas";
import type { TareaDetalle } from "./datos";
import { esNativo } from "./plataforma";
import { navegar } from "./ruta";

const ProdoWidgets = registerPlugin<{ guardar(o: { datos: string }): Promise<void> }>("ProdoWidgets");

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
  const anotar = (t: TareaConEtiquetas) => {
    const previa = tareas.get(t.id);
    if (!previa || t.actualizado_en >= previa.actualizado_en) tareas.set(t.id, t);
  };
  for (const [, l] of qc.getQueriesData<TareaConEtiquetas[]>({ queryKey: ["tareas"] })) l?.forEach(anotar);
  for (const [, t] of qc.getQueriesData<TareaDetalle>({ queryKey: ["tarea"] })) {
    if (!t) continue;
    anotar(t);
    bloques.set(t.id, t.bloques);
  }
  const listas = new Map((qc.getQueryData<Grupo[]>(["grupos"]) ?? []).map((g) => [g.id, g.nombre]));
  const todas = [...tareas.values()];
  return [...ordenar(todas), ...todas.filter((t) => t.completada)].slice(0, MAX_DETALLES).map((t) => ({
    ...aWidget(t, ahora),
    lista: (t.grupo_id && listas.get(t.grupo_id)) || "",
    completada: t.completada,
    bloques: bloques.has(t.id)
      ? [...bloques.get(t.id)!]
          .sort((a, b) => a.posicion - b.posicion)
          .slice(0, MAX_BLOQUES)
          .map(({ tipo, contenido, marcado, nivel }) => ({
            tipo,
            contenido: contenido.slice(0, MAX_TEXTO),
            marcado,
            nivel,
          }))
      : null,
  }));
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
  };
}

let ultimo = "";

async function enviar(qc: QueryClient) {
  const r = armarResumen(qc);
  // Sin cambios no se redibujan los widgets ("actualizado" no cuenta)
  const clave = JSON.stringify({ ...r, actualizado: "" });
  if (clave === ultimo) return;
  ultimo = clave;
  try {
    await ProdoWidgets.guardar({ datos: JSON.stringify(r) });
  } catch {
    // APK viejo sin el plugin: no pasa nada
  }
}

/** Mantiene al día los widgets cuando cambian las tareas, los grupos o Mi día. */
export function useWidgets() {
  const qc = useQueryClient();
  useEffect(() => {
    if (!esNativo()) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const programar = () => {
      clearTimeout(t);
      t = setTimeout(() => enviar(qc), 1000);
    };
    programar();
    const quitar = qc.getQueryCache().subscribe((e) => {
      const k = e.query.queryKey[0];
      if (k === "tareas" || k === "tarea" || k === "grupos" || k === "mi_dia") programar();
    });
    // Al salir de la app se guarda en el momento
    const pausa = AppNativa.addListener("pause", () => {
      clearTimeout(t);
      enviar(qc);
    });
    return () => {
      clearTimeout(t);
      quitar();
      pausa.then((s) => s.remove());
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
