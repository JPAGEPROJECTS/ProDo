"use client";
// Cambios en la nota y las casillas de una tarea: se ven al instante, se guardan uno tras otro
// (una casilla nueva no puede adelantarse a la anterior) y se pueden deshacer y rehacer.
import { aplicarPaso, diferencia, operaciones, type Bloque, type Operacion, type Paso } from "@prodo/core";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { claves, useAccion, type TareaDetalle } from "./datos";

type Accion = (nombre: string, args: unknown) => Promise<unknown>;

interface Cola {
  cadena: Promise<unknown>;
  enCurso: number;
  /** Texto que se está escribiendo y todavía no se manda. */
  texto: { op: Operacion; reloj: ReturnType<typeof setTimeout>; enviar: () => void } | null;
  libreDesde: number;
  /** Llegaron cambios de fuera mientras se guardaba: hay que volver a leer. */
  ignorado: boolean;
}

interface Historial {
  atras: { paso: Paso; grupo?: string; cuando: number }[];
  adelante: Paso[];
}

const colas = new Map<string, Cola>();
const historiales = new Map<string, Historial>();

function cola(id: string) {
  let c = colas.get(id);
  if (!c) colas.set(id, (c = { cadena: Promise.resolve(), enCurso: 0, texto: null, libreDesde: 0, ignorado: false }));
  return c;
}

function historial(id: string) {
  let h = historiales.get(id);
  if (!h) historiales.set(id, (h = { atras: [], adelante: [] }));
  return h;
}

/** true mientras hay cambios propios sin guardar (o recién guardados). */
export function guardandoBloques(id: string) {
  const c = colas.get(id);
  return Boolean(c && (c.texto || c.enCurso > 0 || Date.now() - c.libreDesde < 1500));
}

export function ignorarCambioRemoto(id: string) {
  cola(id).ignorado = true;
}

function mandar(tareaId: string, op: Operacion, accion: Accion, qc: QueryClient) {
  const c = cola(tareaId);
  c.enCurso++;
  c.cadena = c.cadena
    .then(() => accion(op.nombre, op.args))
    .catch((e) => {
      historiales.delete(tareaId);
      c.ignorado = true;
      alert((e as Error).message);
    })
    .finally(() => {
      if (--c.enCurso > 0) return;
      c.libreDesde = Date.now();
      setTimeout(() => {
        if (!c.ignorado || guardandoBloques(tareaId)) return;
        c.ignorado = false;
        void qc.invalidateQueries({ queryKey: claves.tarea(tareaId) });
      }, 1600);
    });
}

function vaciarTexto(tareaId: string) {
  const t = colas.get(tareaId)?.texto;
  if (!t) return;
  clearTimeout(t.reloj);
  cola(tareaId).texto = null;
  t.enviar();
}

/** Escribir se junta durante un momento; todo lo demás sale enseguida, después del texto pendiente. */
function encolar(tareaId: string, ops: Operacion[], accion: Accion, qc: QueryClient) {
  const c = cola(tareaId);
  const soloTexto =
    ops.length === 1 &&
    ops[0]!.nombre === "editar_bloque" &&
    Object.keys(ops[0]!.args).sort().join() === "contenido,id";
  if (soloTexto) {
    const op = ops[0]!;
    if (c.texto && c.texto.op.args.id !== op.args.id) vaciarTexto(tareaId);
    if (c.texto) clearTimeout(c.texto.reloj);
    c.texto = {
      op,
      enviar: () => mandar(tareaId, op, accion, qc),
      reloj: setTimeout(() => vaciarTexto(tareaId), 600),
    };
    return;
  }
  vaciarTexto(tareaId);
  for (const op of ops) mandar(tareaId, op, accion, qc);
}

const juntar = (a: Paso, b: Paso): Paso => ({
  antes: { ...b.antes, ...a.antes },
  despues: { ...a.despues, ...b.despues },
  ordenAntes: a.ordenAntes,
  ordenDespues: b.ordenDespues,
});

export function useBloquesTarea(tareaId: string) {
  const accion = useAccion();
  const qc = useQueryClient();
  const [, setVersion] = useState(0);
  const h = historial(tareaId);

  // Al cerrar la tarea o salir de la app, lo último escrito se manda ya
  useEffect(() => {
    const ya = () => vaciarTexto(tareaId);
    const alOcultar = () => document.visibilityState === "hidden" && ya();
    window.addEventListener("pagehide", ya);
    document.addEventListener("visibilitychange", alOcultar);
    return () => {
      window.removeEventListener("pagehide", ya);
      document.removeEventListener("visibilitychange", alOcultar);
      ya();
    };
  }, [tareaId]);

  const leer = () => qc.getQueryData<TareaDetalle>(claves.tarea(tareaId))?.bloques ?? [];

  function poner(previos: Bloque[], nuevos: Bloque[]) {
    void qc.cancelQueries({ queryKey: claves.tarea(tareaId) });
    qc.setQueryData<TareaDetalle>(claves.tarea(tareaId), (t) => (t ? { ...t, bloques: nuevos } : t));
    encolar(tareaId, operaciones(tareaId, previos, nuevos), accion, qc);
    setVersion((v) => v + 1);
  }

  /** `grupo`: cambios seguidos del mismo grupo (escribir) se deshacen de una vez. */
  function cambiar(f: (b: Bloque[]) => Bloque[], grupo?: string) {
    const previos = leer();
    const nuevos = f(previos).map((b, posicion) => (b.posicion === posicion ? b : { ...b, posicion }));
    const paso = diferencia(previos, nuevos);
    if (!paso) return;
    const actual = historial(tareaId);
    const ultimo = actual.atras.at(-1);
    const ahora = Date.now();
    if (grupo && ultimo?.grupo === grupo && ahora - ultimo.cuando < 1200) {
      ultimo.paso = juntar(ultimo.paso, paso);
      ultimo.cuando = ahora;
    } else {
      actual.atras.push({ paso, grupo, cuando: ahora });
      if (actual.atras.length > 100) actual.atras.shift();
    }
    actual.adelante = [];
    poner(previos, nuevos);
  }

  function deshacer() {
    const x = historial(tareaId).atras.pop();
    if (!x) return;
    historial(tareaId).adelante.push(x.paso);
    const previos = leer();
    poner(previos, aplicarPaso(previos, x.paso, "antes"));
  }

  function rehacer() {
    const paso = historial(tareaId).adelante.pop();
    if (!paso) return;
    historial(tareaId).atras.push({ paso, cuando: 0 });
    const previos = leer();
    poner(previos, aplicarPaso(previos, paso, "despues"));
  }

  return {
    cambiar,
    deshacer,
    rehacer,
    puedeDeshacer: h.atras.length > 0,
    puedeRehacer: h.adelante.length > 0,
  };
}
