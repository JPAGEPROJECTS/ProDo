"use client";
// Recordatorios en pantalla.
// - En el APK: se programan alarmas en el teléfono con el plugin local ProdoAlarmas
//   (android/.../alarmas). Suenan aunque la app esté cerrada y pueden salir a pantalla completa.
// - En la web: con la app abierta, al llegar la hora se muestra AlertaRecordatorio encima de todo.
// La lista sale de la caché: mis recordatorios personales (se expanden sus repeticiones) y el
// aviso de cada tarea (tareas.recordatorio).
import { registerPlugin } from "@capacitor/core";
import type { Perfil, RecordatorioConTarea, TareaConEtiquetas } from "@prodo/core";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { claves, useAccion, usePerfil, useRecordatorios } from "./datos";
import { alarmaDeEnfoque, EVENTO_ENFOQUE } from "./enfoque";
import { esNativo } from "./plataforma";

export interface Alarma {
  id: string;
  tareaId: string;
  titulo: string;
  cuerpo: string;
  /** Epoch en ms */
  cuando: number;
  pantallaCompleta: boolean;
  posponerMin: number;
  /** Recordatorio personal de origen (para posponer o quitar), si lo hay */
  recordatorioId?: string;
}

export interface EstadoPermisos {
  notificaciones: boolean;
  alarmasExactas: boolean;
  pantallaCompleta: boolean;
}

export type TipoPermiso = keyof EstadoPermisos;

interface PluginAlarmas {
  programar(o: { alarmas: string }): Promise<void>;
  estado(): Promise<EstadoPermisos>;
  pedirPermiso(o: { tipo: TipoPermiso }): Promise<EstadoPermisos>;
  probar(o: { pantallaCompleta: boolean }): Promise<void>;
  firebase(): Promise<{ configurado: boolean }>;
}

export const ProdoAlarmas = registerPlugin<PluginAlarmas>("ProdoAlarmas");

/** Evento que pide completar una tarea (lo manda el enlace com.prodo.app://abrir?tarea=..&accion=completar). */
export const EVENTO_COMPLETAR = "prodo:completar-tarea";

const DIAS_ADELANTE = 14;
const MAX_ALARMAS = 100;
const MAX_POR_RECORDATORIO = 20;

/** Próxima vez de una repetición, en la hora local del equipo. */
export function siguienteVez(d: Date, repetir: string, cada = 1) {
  const x = new Date(d);
  switch (repetir) {
    case "minutos":
      x.setMinutes(x.getMinutes() + cada);
      break;
    case "horas":
      x.setHours(x.getHours() + cada);
      break;
    case "diaria":
      x.setDate(x.getDate() + cada);
      break;
    case "laborables":
      do x.setDate(x.getDate() + 1);
      while (x.getDay() === 0 || x.getDay() === 6);
      break;
    case "semanal":
      x.setDate(x.getDate() + 7 * cada);
      break;
    case "mensual":
      x.setMonth(x.getMonth() + cada);
      break;
    case "anual":
      x.setFullYear(x.getFullYear() + cada);
      break;
    default:
      return null;
  }
  return x;
}

function textoVence(fecha: string | null) {
  if (!fecha) return "Tienes esta tarea pendiente";
  const d = new Date(fecha);
  return `Vence ${d.toLocaleDateString("es", { weekday: "short", day: "numeric", month: "short" })}, ${d.toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" })}`;
}

/** Arma las alarmas de los próximos días a partir de la caché. */
export function calcularAlarmas(
  qc: QueryClient,
  perfil: Perfil | null | undefined,
  ahora = Date.now(),
) {
  const limite = ahora + DIAS_ADELANTE * 86_400_000;
  const posponerMin = perfil?.posponer_min ?? 10;
  const lista: Alarma[] = [];

  // 1) Recordatorios personales (con sus repeticiones)
  for (const r of qc.getQueryData<RecordatorioConTarea[]>(claves.recordatorios()) ?? []) {
    if (r.enviado || !r.tareas || r.tareas.completada) continue;
    let d: Date | null = new Date(r.cuando);
    // Los que se repiten cada pocos minutos necesitan más alarmas para cubrir unas horas
    const maximo = r.repetir === "minutos" ? MAX_POR_RECORDATORIO * 3 : MAX_POR_RECORDATORIO;
    // Si la primera vez ya pasó, se salta hasta la próxima sin gastar el cupo
    for (let saltos = 0; d && r.repetir && d.getTime() <= ahora && saltos < 5000; saltos++)
      d = siguienteVez(d, r.repetir, r.repetir_cada);
    // Duración: un número de veces (descontando las que ya sonaron) o hasta una fecha
    const quedan = r.repetir && r.repetir_veces ? Math.max(0, r.repetir_veces - (r.sonado ?? 0)) : Infinity;
    const hasta = r.repetir && r.repetir_hasta ? Date.parse(r.repetir_hasta) : Infinity;
    for (let i = 0; d && i < maximo && i < quedan && d.getTime() <= limite && d.getTime() <= hasta; i++) {
      if (d.getTime() > ahora) {
        lista.push({
          id: `r:${r.id}:${d.getTime()}`,
          tareaId: r.tarea_id,
          titulo: r.tareas.titulo,
          cuerpo: textoVence(r.tareas.fecha_limite),
          cuando: d.getTime(),
          pantallaCompleta: r.pantalla_completa,
          posponerMin,
          recordatorioId: r.id,
        });
      }
      d = r.repetir ? siguienteVez(d, r.repetir, r.repetir_cada) : null;
    }
  }

  // 2) Aviso de cada tarea (tareas.recordatorio), si el perfil quiere recordatorios
  if (perfil?.notif_recordatorios !== false) {
    const tareas = new Map<string, TareaConEtiquetas>();
    for (const [, datos] of qc.getQueriesData<TareaConEtiquetas[] | TareaConEtiquetas>({
      queryKey: ["tareas"],
    })) {
      if (Array.isArray(datos)) datos.forEach((t) => tareas.set(t.id, t));
    }
    for (const [, t] of qc.getQueriesData<TareaConEtiquetas>({ queryKey: ["tarea"] })) {
      if (t && !Array.isArray(t) && t.id) tareas.set(t.id, t);
    }
    for (const t of tareas.values()) {
      if (!t.recordatorio || t.recordatorio_enviado || t.completada) continue;
      const cuando = Date.parse(t.recordatorio);
      if (cuando <= ahora || cuando > limite) continue;
      lista.push({
        id: `t:${t.id}:${cuando}`,
        tareaId: t.id,
        titulo: t.titulo,
        cuerpo: textoVence(t.fecha_limite),
        cuando,
        pantallaCompleta: perfil?.recordatorio_pantalla_completa ?? true,
        posponerMin,
      });
    }
  }

  // 3) Fin de la fase del modo enfoque (solo en el APK: en la web avisa la propia vista)
  const enfoque = esNativo() ? alarmaDeEnfoque(ahora) : null;
  if (enfoque) lista.push({ ...enfoque, pantallaCompleta: false, posponerMin });

  return lista.sort((a, b) => a.cuando - b.cuando).slice(0, MAX_ALARMAS);
}

// ---------- Alertas en pantalla (web) ----------

let cola: Alarma[] = [];
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

export function mostrarAlerta(a: Alarma) {
  if (cola.some((x) => x.id === a.id)) return;
  cola = [...cola, a];
  avisar();
}

export function cerrarAlerta(id: string) {
  cola = cola.filter((a) => a.id !== id);
  avisar();
}

/** La alerta que se está mostrando (la primera de la cola). */
export function useAlertaActual() {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => cola[0] ?? null,
    () => null,
  );
}

// Las que ya sonaron no vuelven a salir al recargar la página
const CLAVE_VISTAS = "prodo-alarmas-vistas";
function vistas(): string[] {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_VISTAS) ?? "[]");
  } catch {
    return [];
  }
}
function marcarVista(id: string) {
  localStorage.setItem(CLAVE_VISTAS, JSON.stringify([id, ...vistas()].slice(0, 200)));
}

/**
 * Mantiene las alarmas al día con la caché. En el APK las programa en el teléfono;
 * en la web pone un temporizador para la siguiente y la muestra en pantalla.
 */
export function useAlarmas() {
  const qc = useQueryClient();
  const { data: perfil } = usePerfil();
  const accion = useAccion();
  // Mantiene viva la lista completa: sin alguien que la observe, al crear o cambiar un recordatorio
  // solo quedaba marcada como vieja y la alarma no se programaba hasta la siguiente precarga.
  useRecordatorios();

  // Completar desde el enlace de la alarma nativa
  useEffect(() => {
    const completar = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (!id) return;
      accion("editar_tarea", { id, completada: true })
        .catch(() => {})
        .finally(() => {
          qc.invalidateQueries({ queryKey: ["tareas"] });
          qc.invalidateQueries({ queryKey: ["tarea", id] });
          qc.invalidateQueries({ queryKey: claves.recordatorios() });
        });
    };
    window.addEventListener(EVENTO_COMPLETAR, completar);
    return () => window.removeEventListener(EVENTO_COMPLETAR, completar);
  }, [accion, qc]);

  useEffect(() => {
    let ultimo = "";
    let espera: ReturnType<typeof setTimeout> | undefined;
    let temporizador: ReturnType<typeof setTimeout> | undefined;

    const aplicar = () => {
      const lista = calcularAlarmas(qc, perfil);
      if (esNativo()) {
        const json = JSON.stringify(lista);
        if (json === ultimo) return;
        ultimo = json;
        ProdoAlarmas.programar({ alarmas: json }).catch(() => {});
        return;
      }
      // Web: temporizador hasta la siguiente que no se haya mostrado
      clearTimeout(temporizador);
      const ya = new Set(vistas());
      const sig = lista.find((a) => !ya.has(a.id));
      if (!sig) return;
      const falta = Math.min(sig.cuando - Date.now(), 2 ** 31 - 1);
      temporizador = setTimeout(
        () => {
          marcarVista(sig.id);
          mostrarAlerta(sig);
          aplicar();
        },
        Math.max(0, falta),
      );
    };

    // Recalcula poco después de cada cambio de la caché
    const programar = () => {
      clearTimeout(espera);
      espera = setTimeout(aplicar, 1500);
    };
    aplicar();
    const sub = qc.getQueryCache().subscribe(programar);
    window.addEventListener(EVENTO_ENFOQUE, aplicar);
    // Por si el equipo se durmió o cambió la hora
    const cada = setInterval(aplicar, 5 * 60_000);
    return () => {
      sub();
      window.removeEventListener(EVENTO_ENFOQUE, aplicar);
      clearTimeout(espera);
      clearTimeout(temporizador);
      clearInterval(cada);
    };
  }, [qc, perfil]);
}
