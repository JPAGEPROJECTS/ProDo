"use client";
// Hooks de datos (TanStack Query) construidos sobre las acciones del núcleo.
import {
  diaLocal,
  ESQUEMA,
  idsDeMiDia,
  listarNotificaciones,
  mapaCompartidos,
  misAsignadas,
  miPerfil,
  tareasCompartidas,
  tareasCompartidasConmigo,
  tareasDeMiDia,
  tareasEntre,
  type Bloque,
  type Etiqueta,
  type Grupo,
  type MapaCompartidos,
  type Notificacion,
  type Perfil,
  type Plantilla,
  type Tarea,
  type RecordatorioConTarea,
  type TareaConEtiquetas,
} from "@prodo/core";
import { onlineManager, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { guardandoBloques, ignorarCambioRemoto } from "./bloquesTarea";
import { misGruposCompartidos, participacion } from "./compartidas";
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
  plantillas: ["plantillas"] as const,
  /** Mis recordatorios personales: ["recordatorios"] = los que van a sonar; con id = los de esa tarea. */
  recordatorios: (tareaId?: string) =>
    (tareaId ? ["recordatorios", tareaId] : ["recordatorios"]) as readonly string[],
  /** Ids de las tareas en "Mi día" para esa fecha (AAAA-MM-DD, día local del equipo). */
  miDia: (fecha: string) => ["mi_dia", fecha] as const,
  /** Todo lo compartido que veo y los perfiles, para los avatares (compartidas.ts). */
  compartidos: ["compartidos-mapa"] as const,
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

type Accion = <T = unknown>(nombre: string, args: unknown) => Promise<T>;

/** Consulta las tareas de una vista, grupo o etiqueta (la usa useTareas y la precarga). */
async function consultarTareas(
  ruta: Pick<Ruta, "vista" | "grupo" | "etiqueta">,
  accion: Accion,
  uid: string | undefined,
): Promise<TareaConEtiquetas[]> {
  const sb = supabase();
  if (ruta.grupo)
    return accion("buscar_tareas", { grupo_id: ruta.grupo, estado: "todas", limite: 200 });
  if (ruta.etiqueta)
    return accion("buscar_tareas", { etiqueta: ruta.etiqueta, estado: "todas", limite: 200 });
  switch (ruta.vista) {
    case "hoy": {
      // Hoy = con fecha límite hasta hoy (o vencidas) + las que la persona puso en "Mi día"
      const [porFecha, miDia] = await Promise.all([
        tareasEntre(sb, null, finDeHoy()) as Promise<TareaConEtiquetas[]>,
        // Si falla (por ejemplo, sin la tabla mi_dia todavía), Hoy sigue mostrando las de fecha
        tareasDeMiDia(sb, diaLocal()).catch(() => [] as TareaConEtiquetas[]),
      ]);
      const ids = new Set(porFecha.map((t) => t.id));
      return [...porFecha, ...miDia.filter((t) => !ids.has(t.id))];
    }
    case "proximas": {
      const hasta = finDeHoy();
      hasta.setDate(hasta.getDate() + 7);
      return tareasEntre(sb, finDeHoy(), hasta) as Promise<TareaConEtiquetas[]>;
    }
    case "compartidas": {
      if (!uid) return [];
      const [mapa, grupos] = await Promise.all([
        mapaCompartidos(sb),
        accion<Grupo[]>("listar_grupos", {}),
      ]);
      const tareas = [
        ...new Set(mapa.filas.filter((f) => f.tarea_id).map((f) => f.tarea_id as string)),
      ];
      return tareasCompartidas(sb, uid, {
        tareas,
        grupos: misGruposCompartidos(mapa, grupos, uid),
      }) as Promise<TareaConEtiquetas[]>;
    }
    case "asignadas":
      return (await misAsignadas(sb)).map((t) => ({
        ...t,
        tarea_etiquetas: [],
      })) as TareaConEtiquetas[];
    case "bandeja": {
      // Sin lista = mis tareas sin lista + las que me compartieron directamente y no están en
      // una lista que yo vea. Incluye las completadas: si el dueño la termina, aquí sale terminada.
      const [propias, compartidas, grupos] = await Promise.all([
        accion<TareaConEtiquetas[]>("buscar_tareas", { sin_grupo: true, estado: "todas", limite: 200 }),
        uid ? tareasCompartidasConmigo(sb, uid).catch(() => [] as TareaConEtiquetas[]) : [],
        accion<Grupo[]>("listar_grupos", {}).catch(() => [] as Grupo[]),
      ]);
      const visibles = new Set(grupos.map((g) => g.id));
      const mias = propias.filter((t) => t.dueno_id === uid);
      const ids = new Set(mias.map((t) => t.id));
      const deOtros = compartidas.filter(
        (t) => !ids.has(t.id) && (!t.grupo_id || !visibles.has(t.grupo_id)),
      );
      return [...mias, ...deOtros].sort(
        (a, b) => Number(a.completada) - Number(b.completada) || a.posicion - b.posicion,
      );
    }
    default:
      return accion("buscar_tareas", { estado: "pendientes", limite: 200 });
  }
}

export function usePlantillas() {
  const accion = useAccion();
  const { sesion } = useSesion();
  return useQuery({
    queryKey: claves.plantillas,
    enabled: Boolean(sesion),
    queryFn: () => accion<Plantilla[]>("listar_plantillas", {}),
  });
}

/** Mis recordatorios personales que van a sonar, o los de una tarea. */
export function useRecordatorios(tareaId?: string) {
  const accion = useAccion();
  const { sesion } = useSesion();
  return useQuery({
    queryKey: claves.recordatorios(tareaId),
    enabled: Boolean(sesion),
    queryFn: () =>
      accion<RecordatorioConTarea[]>("listar_recordatorios", tareaId ? { tarea_id: tareaId } : {}),
  });
}

/** Todo lo compartido que veo y los perfiles de las personas (para avatares). */
export function useMapaCompartidos() {
  const { sesion } = useSesion();
  return useQuery<MapaCompartidos>({
    queryKey: claves.compartidos,
    enabled: Boolean(sesion),
    staleTime: 60_000,
    queryFn: () => mapaCompartidos(supabase()),
  });
}

/** Avatar de una persona (perfiles.avatar) desde el mapa ya cargado; null = iniciales. */
export function useAvatarDe(id: string | null): string | null {
  const { data: mapa } = useMapaCompartidos();
  if (!id || !mapa) return null;
  return mapa.personas.find((p) => p.id === id)?.avatar ?? null;
}

/** Con quién está compartida una tarea (o quién me la compartió), o null si no lo está. */
export function useParticipacion(tarea: Pick<Tarea, "id" | "dueno_id" | "grupo_id"> | undefined) {
  const { sesion } = useSesion();
  const { data: mapa } = useMapaCompartidos();
  const { data: grupos = [] } = useGrupos();
  return tarea ? participacion(tarea, mapa, grupos, sesion?.user.id) : null;
}

/** Ids de las tareas que puse en "Mi día" hoy. */
export function useMiDia() {
  const { sesion } = useSesion();
  const fecha = diaLocal();
  const q = useQuery({
    queryKey: claves.miDia(fecha),
    enabled: Boolean(sesion),
    queryFn: () => idsDeMiDia(supabase(), fecha),
  });
  return { ids: new Set(q.data ?? []), fecha };
}

export type MotivoSugerencia = "ayer" | "pronto" | "asignada";
export interface Sugerencia {
  tarea: TareaConEtiquetas;
  motivo: MotivoSugerencia;
}

/**
 * Sugerencias para "Mi día": lo que quedó de ayer en Mi día, lo que vence en los próximos 3 días
 * y lo asignado a mí. Sin las completadas; la vista quita las que ya están en Hoy.
 */
export function useSugerenciasMiDia(activo: boolean) {
  const { sesion } = useSesion();
  const fecha = diaLocal();
  return useQuery({
    queryKey: ["sugerencias", fecha],
    enabled: Boolean(sesion) && activo,
    staleTime: 60_000,
    queryFn: async (): Promise<Sugerencia[]> => {
      const sb = supabase();
      const ayer = new Date();
      ayer.setDate(ayer.getDate() - 1);
      const en3dias = finDeHoy();
      en3dias.setDate(en3dias.getDate() + 3);
      const [deAyer, pronto, asignadas] = await Promise.all([
        tareasDeMiDia(sb, diaLocal(null, ayer)).catch(() => [] as TareaConEtiquetas[]),
        tareasEntre(sb, finDeHoy(), en3dias) as Promise<TareaConEtiquetas[]>,
        misAsignadas(sb).catch(() => []),
      ]);
      const vistas = new Set<string>();
      const lista: Sugerencia[] = [];
      const agregar = (l: TareaConEtiquetas[], motivo: MotivoSugerencia) => {
        for (const t of l) {
          if (t.completada || vistas.has(t.id)) continue;
          vistas.add(t.id);
          lista.push({ tarea: t, motivo });
        }
      };
      agregar(deAyer, "ayer");
      agregar(pronto, "pronto");
      agregar(asignadas.map((t) => ({ ...t, tarea_etiquetas: [] })) as TareaConEtiquetas[], "asignada");
      return lista;
    },
  });
}

/** Agrega o quita una tarea de "Mi día" (al instante en pantalla; sin red queda en cola). */
export function useAlternarMiDia() {
  const accion = useAccion();
  const qc = useQueryClient();
  return async (id: string, enHoy: boolean) => {
    const fecha = diaLocal();
    // Optimista: el sol cambia al instante
    qc.setQueryData<string[]>(claves.miDia(fecha), (l = []) =>
      enHoy ? [...new Set([...l, id])] : l.filter((x) => x !== id),
    );
    try {
      await accion("poner_en_hoy", { id, en_hoy: enHoy, fecha });
    } catch (e) {
      alert((e as Error).message);
    }
    qc.invalidateQueries({ queryKey: ["mi_dia"] });
    qc.invalidateQueries({ queryKey: claves.tareas("v:hoy") });
    qc.invalidateQueries({ queryKey: ["sugerencias"] });
  };
}

export function useTareas(ruta: Ruta) {
  const accion = useAccion();
  const { sesion } = useSesion();
  return useQuery({
    queryKey: claves.tareas(claveRuta(ruta)),
    queryFn: () => consultarTareas(ruta, accion, sesion?.user.id),
  });
}

export function useTarea(id: string | null) {
  const accion = useAccion();
  const qc = useQueryClient();
  return useQuery({
    queryKey: claves.tarea(id ?? ""),
    enabled: Boolean(id),
    queryFn: async () => {
      const t = await accion<TareaDetalle>("ver_tarea", { id });
      // Con cambios propios sin guardar, el servidor va atrasado: se conservan los locales
      const local = qc.getQueryData<TareaDetalle>(claves.tarea(id!));
      return local && guardandoBloques(id!) ? { ...t, bloques: local.bloques } : t;
    },
    // Sin conexión y sin detalle guardado: se muestra lo que hay en las listas (sin bloques)
    placeholderData: () => {
      for (const [, l] of qc.getQueriesData<TareaConEtiquetas[]>({ queryKey: ["tareas"] })) {
        const t = l?.find((x) => x.id === id);
        if (t) return { ...t, bloques: [], rol: null, etiquetas: [] };
      }
      return undefined;
    },
  });
}

// ---------- Precarga para usar la app sin conexión ----------

const VISTAS = ["hoy", "proximas", "asignadas", "bandeja", "compartidas", "todas"] as const;
let ultimaPrecarga = 0;
let precargaActiva: (() => Promise<boolean>) | null = null;

/** Lanza la precarga ya mismo (Ajustes → Sin conexión). Devuelve si terminó bien. */
export function precargarAhora() {
  ultimaPrecarga = 0;
  return precargaActiva ? precargaActiva() : Promise.resolve(false);
}

/**
 * Descarga en segundo plano todas las vistas, grupos, etiquetas y el detalle de las tareas,
 * para que se puedan abrir sin conexión aunque no se hayan visitado. Como mucho cada 10 minutos.
 */
export function usePrecarga() {
  const accion = useAccion();
  const qc = useQueryClient();
  const { sesion } = useSesion();
  const uid = sesion?.user.id;
  const ref = useRef(accion);
  useEffect(() => {
    ref.current = accion;
  });
  useEffect(() => {
    if (!uid) return;
    const precargar = async () => {
      if (!onlineManager.isOnline() || Date.now() - ultimaPrecarga < 10 * 60_000) return false;
      ultimaPrecarga = Date.now();
      const a: Accion = (n, x) => ref.current(n, x);
      try {
        const [grupos, etiquetas] = await Promise.all([
          qc.fetchQuery({ queryKey: claves.grupos, queryFn: () => a<Grupo[]>("listar_grupos", {}) }),
          qc.fetchQuery({ queryKey: claves.etiquetas, queryFn: () => a<Etiqueta[]>("listar_etiquetas", {}) }),
          qc.prefetchQuery({ queryKey: claves.perfil, queryFn: () => miPerfil(supabase(), uid) }),
          qc.prefetchQuery({ queryKey: claves.notificaciones, queryFn: () => listarNotificaciones(supabase()) }),
          qc.prefetchQuery({ queryKey: claves.miDia(diaLocal()), queryFn: () => idsDeMiDia(supabase(), diaLocal()) }),
          qc.prefetchQuery({ queryKey: claves.compartidos, queryFn: () => mapaCompartidos(supabase()) }),
          qc.prefetchQuery({ queryKey: claves.plantillas, queryFn: () => a<Plantilla[]>("listar_plantillas", {}) }),
          qc.prefetchQuery({
            queryKey: claves.recordatorios(),
            queryFn: () => a<RecordatorioConTarea[]>("listar_recordatorios", {}),
          }),
        ]);
        const rutas: Pick<Ruta, "vista" | "grupo" | "etiqueta">[] = [
          ...VISTAS.map((vista) => ({ vista, grupo: null, etiqueta: null })),
          ...grupos.map((g) => ({ vista: null, grupo: g.id, etiqueta: null })),
          ...etiquetas.map((e) => ({ vista: null, grupo: null, etiqueta: e.id })),
        ];
        const ids = new Set<string>();
        await enLotes(rutas, 4, async (r) => {
          const l = await qc.fetchQuery({
            queryKey: claves.tareas(claveRuta(r as Ruta)),
            queryFn: () => consultarTareas(r, a, uid),
            staleTime: 60_000,
          });
          l.forEach((t) => ids.add(t.id));
        });
        // Detalle (con bloques) de hasta 300 tareas
        await enLotes([...ids].slice(0, 300), 4, (id) =>
          qc.prefetchQuery({
            queryKey: claves.tarea(id),
            queryFn: () => a<TareaDetalle>("ver_tarea", { id }),
            staleTime: 30 * 60_000,
          }),
        );
        localStorage.setItem("prodo-ultima-precarga", String(Date.now()));
        return true;
      } catch {
        ultimaPrecarga = 0; // se reintenta en la próxima oportunidad
        return false;
      }
    };
    precargaActiva = precargar;
    const t = setTimeout(precargar, 1500);
    const quitar = onlineManager.subscribe((enLinea) => enLinea && void precargar());
    const reloj = setInterval(precargar, 10 * 60_000);
    return () => {
      clearTimeout(t);
      quitar();
      clearInterval(reloj);
      if (precargaActiva === precargar) precargaActiva = null;
    };
  }, [uid, qc]);
}

async function enLotes<T>(items: T[], n: number, f: (x: T) => Promise<unknown>) {
  for (let i = 0; i < items.length; i += n) {
    await Promise.all(items.slice(i, i + n).map((x) => f(x).catch(() => null)));
  }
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
        qc.invalidateQueries({ queryKey: claves.compartidos });
        qc.invalidateQueries({ queryKey: ["tareas"] });
      })
      .on("postgres_changes", { event: "*", schema: ESQUEMA, table: "tareas" }, (c) => {
        const cambio = c as unknown as Cambio<TareaConEtiquetas>;
        qc.invalidateQueries({ queryKey: ["tareas"] });
        // Al completar, borrar o renombrar una tarea cambian sus alarmas
        qc.invalidateQueries({ queryKey: claves.recordatorios() });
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
        if (guardandoBloques(id)) return ignorarCambioRemoto(id);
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
          if (guardandoBloques(id)) return ignorarCambioRemoto(id);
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
