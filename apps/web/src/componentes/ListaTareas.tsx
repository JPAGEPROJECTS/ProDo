"use client";
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { TareaConEtiquetas } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { COLOR } from "@/lib/colores";
import { claves, useAccion, useEtiquetas, useTareas } from "@/lib/datos";
import { navegar, type Ruta } from "@/lib/ruta";

export function formatearFecha(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  const hoy = new Date();
  const manana = new Date();
  manana.setDate(hoy.getDate() + 1);
  const hora = d.toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === hoy.toDateString()) return `Hoy ${hora}`;
  if (d.toDateString() === manana.toDateString()) return `Mañana ${hora}`;
  return (
    d.toLocaleDateString("es", { weekday: "short", day: "numeric", month: "short" }) + ` ${hora}`
  );
}

export function ListaTareas({ ruta }: { ruta: Ruta }) {
  const { data: tareas = [], isLoading, error } = useTareas(ruta);
  const accion = useAccion();
  const qc = useQueryClient();
  const [nuevo, setNuevo] = useState("");
  const [verCompletadas, setVerCompletadas] = useState(false);
  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
  );
  const ordenable = Boolean(ruta.grupo || ruta.vista === "bandeja");
  const pendientes = tareas.filter((t) => !t.completada);
  const completadas = tareas.filter((t) => t.completada);
  const clave = claves.tareas(
    ruta.grupo ? `g:${ruta.grupo}` : ruta.etiqueta ? `e:${ruta.etiqueta}` : `v:${ruta.vista}`,
  );

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    const titulo = nuevo.trim();
    if (!titulo) return;
    setNuevo("");
    const extra: Record<string, unknown> = {};
    if (ruta.grupo) extra.grupo_id = ruta.grupo;
    if (ruta.vista === "hoy") {
      const d = new Date();
      d.setHours(23, 0, 0, 0);
      extra.fecha_limite = d.toISOString();
    }
    try {
      const t = await accion<{ id: string }>("crear_tarea", { titulo, ...extra });
      if (ruta.etiqueta)
        await accion("etiquetar_tarea", { tarea_id: t.id, etiqueta: ruta.etiqueta });
    } catch (err) {
      alert((err as Error).message);
    }
    qc.invalidateQueries({ queryKey: ["tareas"] });
  }

  async function alternar(t: TareaConEtiquetas) {
    // Optimista: se marca al instante y se revierte si falla
    qc.setQueryData<TareaConEtiquetas[]>(clave, (l) =>
      l?.map((x) => (x.id === t.id ? { ...x, completada: !t.completada } : x)),
    );
    try {
      await accion("completar_tarea", { id: t.id, completada: !t.completada });
    } catch (err) {
      alert((err as Error).message);
    }
    qc.invalidateQueries({ queryKey: ["tareas"] });
  }

  async function soltar(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const de = pendientes.findIndex((t) => t.id === e.active.id);
    const a = pendientes.findIndex((t) => t.id === e.over!.id);
    const orden = arrayMove(pendientes, de, a);
    qc.setQueryData<TareaConEtiquetas[]>(clave, [...orden, ...completadas]);
    await Promise.all(
      orden.map((t, i) =>
        t.posicion !== i
          ? accion("mover_tarea", { id: t.id, posicion: i }).catch(() => null)
          : null,
      ),
    );
    qc.invalidateQueries({ queryKey: ["tareas"] });
  }

  return (
    <div className="mx-auto max-w-3xl px-3 py-3">
      <form onSubmit={crear} className="mb-3">
        <input
          className="campo"
          placeholder="＋ Agregar tarea"
          value={nuevo}
          onChange={(e) => setNuevo(e.target.value)}
          enterKeyHint="done"
        />
      </form>
      {isLoading && <p className="p-4 text-center text-sm text-zinc-500">Cargando…</p>}
      {error && <p className="p-4 text-center text-sm text-red-600">{(error as Error).message}</p>}
      {!isLoading && pendientes.length === 0 && (
        <p className="p-8 text-center text-sm text-zinc-500">No hay tareas pendientes aquí. 🎉</p>
      )}
      <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={soltar}>
        <SortableContext
          items={pendientes.map((t) => t.id)}
          strategy={verticalListSortingStrategy}
          disabled={!ordenable}
        >
          <ul className="flex flex-col">
            {pendientes.map((t) => (
              <FilaTarea key={t.id} tarea={t} onAlternar={() => alternar(t)} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {completadas.length > 0 && (
        <div className="mt-4">
          <button
            className="px-2 text-sm text-zinc-500"
            onClick={() => setVerCompletadas(!verCompletadas)}
          >
            {verCompletadas ? "▾" : "▸"} Completadas ({completadas.length})
          </button>
          {verCompletadas && (
            <ul className="flex flex-col opacity-60">
              {completadas.map((t) => (
                <FilaTarea key={t.id} tarea={t} onAlternar={() => alternar(t)} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function FilaTarea({ tarea, onAlternar }: { tarea: TareaConEtiquetas; onAlternar: () => void }) {
  const s = useSortable({ id: tarea.id });
  const { data: etiquetas = [] } = useEtiquetas();
  const mias = etiquetas.filter((e) =>
    tarea.tarea_etiquetas?.some((te) => te.etiqueta_id === e.id),
  );
  const vencida =
    tarea.fecha_limite && !tarea.completada && new Date(tarea.fecha_limite) < new Date();
  return (
    <li
      ref={s.setNodeRef}
      style={{ transform: CSS.Transform.toString(s.transform), transition: s.transition }}
      className={`flex items-center gap-2 border-b border-zinc-100 py-1 dark:border-zinc-900 ${s.isDragging ? "relative z-10 rounded-lg bg-white shadow-lg dark:bg-zinc-900" : ""}`}
    >
      <button
        onClick={onAlternar}
        aria-label={tarea.completada ? "Marcar pendiente" : "Completar"}
        className={`flex h-10 w-10 shrink-0 items-center justify-center`}
      >
        <span
          className={`flex h-5 w-5 items-center justify-center rounded-full border-2 text-xs text-white ${
            tarea.completada
              ? "border-indigo-600 bg-indigo-600"
              : tarea.color !== "ninguno"
                ? COLOR[tarea.color].borde
                : "border-zinc-400"
          }`}
        >
          {tarea.completada ? "✓" : ""}
        </span>
      </button>
      <button
        className="flex min-w-0 flex-1 touch-manipulation flex-col items-start py-1 text-left"
        onClick={() => navegar({ tarea: tarea.id })}
        {...s.attributes}
        {...s.listeners}
      >
        <span className={`w-full truncate ${tarea.completada ? "line-through" : ""}`}>
          {tarea.titulo}
          {tarea.creada_por_ia && (
            <span title="Creada por IA" className="ml-1.5 align-middle text-xs text-indigo-500">
              ✨
            </span>
          )}
        </span>
        {(tarea.fecha_limite || mias.length > 0 || tarea.asignado_a) && (
          <span className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            {tarea.fecha_limite && (
              <span className={vencida ? "text-red-600" : ""}>
                📅 {formatearFecha(tarea.fecha_limite)}
              </span>
            )}
            {tarea.asignado_a && <span>👤</span>}
            {mias.map((e) => (
              <span key={e.id} className={COLOR[e.color].texto}>
                #{e.nombre}
              </span>
            ))}
          </span>
        )}
      </button>
      {tarea.color !== "ninguno" && (
        <span className={`mr-2 h-2.5 w-2.5 shrink-0 rounded-full ${COLOR[tarea.color].punto}`} />
      )}
    </li>
  );
}
