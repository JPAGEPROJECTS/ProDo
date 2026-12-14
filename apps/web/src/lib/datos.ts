"use client";
// Hooks de datos (TanStack Query) construidos sobre las acciones del núcleo.
import {
  ESQUEMA,
  listarNotificaciones,
  misAsignadas,
  miPerfil,
  tareasEntre,
  type Bloque,
  type Etiqueta,
  type Grupo,
  type Notificacion,
  type Perfil,
  type TareaConEtiquetas,
} from "@prodo/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import type { Ruta } from "./ruta";
import { useCtx, useSesion } from "./sesion";
import { ejecutarConRespaldo } from "./sinConexion";
import { supabase } from "./supabase";

export type TareaDetalle = TareaConEtiquetas & {
  bloques: Bloque[];
  rol: "dueno" | "editor" | "lector" | null;
  etiquetas: Etiqueta[];
};

export const claves = {
  grupos: ["grupos"] as const,
  etiquetas: ["etiquetas"] as const,
  tareas: (r: string) => ["tareas", r] as const,
  tarea: (id: string) => ["tarea", id] as const,
  perfil: ["perfil"] as const,
  notificaciones: ["notificaciones"] as const,
};

/**
 * Ejecuta una acción del núcleo con la sesión actual.
 * Las escrituras funcionan sin conexión: se encolan y se sincronizan al volver la red (sinConexion.ts).
 */
export function useAccion() {
  const ctx = useCtx();
  const qc = useQueryClient();
  return <T = unknown>(nombre: string, args: unknown) =>
    ejecutarConRespaldo<T>(nombre, args, ctx, qc);
}

export function useGrupos() {
  const accion = useAccion();
  return useQuery({ queryKey: claves.grupos, queryFn: () => accion<Grupo[]>("listar_grupos", {}) });
}

export function useEtiquetas() {
  const accion = useAccion();
  return useQuery({
    queryKey: claves.etiquetas,
    queryFn: () => accion<Etiqueta[]>("listar_etiquetas", {}),
  });
}

export function usePerfil() {
  const { sesion } = useSesion();
  return useQuery({
    queryKey: claves.perfil,
    enabled: Boolean(sesion),
    queryFn: () => miPerfil(supabase(), sesion!.user.id) as Promise<Perfil | null>,
  });
}

function claveRuta(r: Ruta) {
  return r.grupo ? `g:${r.grupo}` : r.etiqueta ? `e:${r.etiqueta}` : `v:${r.vista}`;
}

function finDeHoy() {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
}

export function useTareas(ruta: Ruta) {
  const accion = useAccion();
  const { sesion } = useSesion();
  const clave = claveRuta(ruta);
  return useQuery({
    queryKey: claves.tareas(clave),
    queryFn: async (): Promise<TareaConEtiquetas[]> => {
      const sb = supabase();
      if (ruta.grupo)
        return accion("buscar_tareas", { grupo_id: ruta.grupo, estado: "todas", limite: 200 });
      if (ruta.etiqueta)
        return accion("buscar_tareas", { etiqueta: ruta.etiqueta, estado: "todas", limite: 200 });
      switch (ruta.vista) {
        case "hoy":
          return tareasEntre(sb, null, finDeHoy()) as Promise<TareaConEtiquetas[]>;
        case "proximas": {
          const hasta = finDeHoy();
          hasta.setDate(hasta.getDate() + 7);
          return tareasEntre(sb, finDeHoy(), hasta) as Promise<TareaConEtiquetas[]>;
        }
        case "asignadas":
          return (await misAsignadas(sb)).map((t) => ({
            ...t,
            tarea_etiquetas: [],
          })) as TareaConEtiquetas[];
        case "bandeja": {
          const r = await accion<TareaConEtiquetas[]>("buscar_tareas", {
            sin_grupo: true,
            estado: "todas",
            limite: 200,
          });
          return r.filter((t) => t.dueno_id === sesion?.user.id);
        }
        default:
          return accion("buscar_tareas", { estado: "pendientes", limite: 200 });
      }
    },
  });
}

export function useTarea(id: string | null) {
  const accion = useAccion();
  return useQuery({
    queryKey: claves.tarea(id ?? ""),
    enabled: Boolean(id),
    queryFn: () => accion<TareaDetalle>("ver_tarea", { id }),
  });
}

export function useNotificaciones() {
  const { sesion } = useSesion();
  return useQuery({
    queryKey: claves.notificaciones,
    enabled: Boolean(sesion),
    queryFn: () => listarNotificaciones(supabase()) as Promise<Notificacion[]>,
  });
}

/** Mutación genérica: ejecuta una acción y luego invalida las claves indicadas. */
export function useMutarAccion(
  invalidar: readonly (readonly unknown[])[] = [["tareas"], ["tarea"]],
) {
  const accion = useAccion();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ nombre, args }: { nombre: string; args: unknown }) => accion(nombre, args),
    onSettled: () => invalidar.forEach((k) => qc.invalidateQueries({ queryKey: k })),
  });
}

// ---------- Tiempo real ----------

type Cambio<T> = { eventType: "INSERT" | "UPDATE" | "DELETE"; new: T; old: Partial<T> };

/** Escucha grupos, tareas y notificaciones del usuario (RLS filtra lo que llega). */
export function useTiempoRealGeneral() {
  const qc = useQueryClient();
  const { sesion } = useSesion();
  const uid = sesion?.user.id;
  useEffect(() => {
    if (!uid) return;
    const sb = supabase();
    const canal = sb
      .channel("general-" + uid)
      .on("postgres_changes", { event: "*", schema: ESQUEMA, table: "grupos" }, () =>
        qc.invalidateQueries({ queryKey: claves.grupos }),
      )
      .on("postgres_changes", { event: "*", schema: ESQUEMA, table: "compartidos" }, () => {
        qc.invalidateQueries({ queryKey: claves.grupos });
        qc.invalidateQueries({ queryKey: ["tareas"] });
      })
      .on("postgres_changes", { event: "*", schema: ESQUEMA, table: "tareas" }, (c) => {
        const cambio = c as unknown as Cambio<TareaConEtiquetas>;
        qc.invalidateQueries({ queryKey: ["tareas"] });
        const id = cambio.new?.id ?? cambio.old?.id;
        if (!id) return;
        if (cambio.eventType === "DELETE") qc.removeQueries({ queryKey: claves.tarea(id) });
        else
          qc.setQueryData<TareaDetalle>(claves.tarea(id), (prev) =>
            prev ? { ...prev, ...cambio.new, tarea_etiquetas: prev.tarea_etiquetas } : prev,
          );
      })
      .on(
        "postgres_changes",
        { event: "*", schema: ESQUEMA, table: "notificaciones", filter: `usuario_id=eq.${uid}` },
        () => qc.invalidateQueries({ queryKey: claves.notificaciones }),
      )
      .subscribe();
    return () => {
      sb.removeChannel(canal);
    };
  }, [uid, qc]);
}

/** Escucha los bloques de la tarea abierta y los aplica por id (en DELETE solo llega el id). */
export function useTiempoRealTarea(id: string | null) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!id) return;
    const sb = supabase();
    const canal = sb
      .channel("tarea-" + id)
      // Los DELETE no admiten filtro en Realtime: llegan todos (solo con el id) y se quitan si están aquí
      .on("postgres_changes", { event: "DELETE", schema: ESQUEMA, table: "bloques" }, (c) => {
        const idBorrado = (c.old as Partial<Bloque>).id;
        qc.setQueryData<TareaDetalle>(claves.tarea(id), (prev) =>
          prev && prev.bloques.some((b) => b.id === idBorrado)
            ? { ...prev, bloques: prev.bloques.filter((b) => b.id !== idBorrado) }
            : prev,
        );
      })
      .on(
        "postgres_changes",
        { event: "*", schema: ESQUEMA, table: "bloques", filter: `tarea_id=eq.${id}` },
        (c) => {
          const cambio = c as unknown as Cambio<Bloque>;
          qc.setQueryData<TareaDetalle>(claves.tarea(id), (prev) => {
            if (!prev) return prev;
            let bloques = prev.bloques;
            if (cambio.eventType === "DELETE") {
              bloques = bloques.filter((b) => b.id !== cambio.old.id);
            } else if (bloques.some((b) => b.id === cambio.new.id)) {
              bloques = bloques.map((b) => (b.id === cambio.new.id ? { ...b, ...cambio.new } : b));
            } else {
              bloques = [...bloques, cambio.new];
            }
            return { ...prev, bloques: [...bloques].sort((a, b) => a.posicion - b.posicion) };
          });
        },
      )
      .subscribe();
    return () => {
      sb.removeChannel(canal);
    };
  }, [id, qc]);
}
