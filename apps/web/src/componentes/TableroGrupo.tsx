"use client";
// Vista tablero (kanban) de un grupo: una columna para las tareas del propio grupo ("Sin sección")
// y una por cada subgrupo directo. Arrastrar entre columnas mueve la tarea de grupo (mover_tarea).
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Grupo, TareaConEtiquetas } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronDown, ChevronRight, Inbox, Plus, Repeat, Sparkles, Users } from "lucide-react";
import { useState } from "react";
import { COLOR, tc } from "@/lib/colores";
import { nombreDe } from "@/lib/compartidas";
import { claves, useAccion, useGrupos, useParticipacion, useTareas } from "@/lib/datos";
import { textoRepeticion } from "@/lib/repeticion";
import { navegar, type Ruta } from "@/lib/ruta";
import { formatearFecha } from "./ListaTareas";
import { AvatarPersona, Casilla, PilaAvatares } from "./ui";

// ---------- Preferencia Lista / Tablero por grupo (localStorage) ----------

const claveModo = (id: string) => `prodo-modo-${id}`;

/** ¿El grupo se ve como tablero? Se recuerda por grupo en este equipo. */
export function useModoTablero(grupoId: string | null): [boolean, (v: boolean) => void] {
  const [, forzar] = useState(0);
  let tablero = false;
  if (grupoId && typeof window !== "undefined") {
    try {
      tablero = localStorage.getItem(claveModo(grupoId)) === "tablero";
    } catch {
      // sin localStorage: siempre lista
    }
  }
  const fijar = (v: boolean) => {
    if (!grupoId) return;
    try {
      if (v) localStorage.setItem(claveModo(grupoId), "tablero");
      else localStorage.removeItem(claveModo(grupoId));
    } catch {
      // sin localStorage: no se recuerda
    }
    forzar((n) => n + 1);
  };
  return [tablero, fijar];
}

// ---------- Tablero ----------

interface Columna {
  /** grupo_id de las tareas de la columna */
  id: string;
  nombre: string;
  grupo: Grupo | null;
}

const claveColumna = (id: string) => claves.tareas(`g:${id}`);

export function TableroGrupo({ ruta, grupo }: { ruta: Ruta; grupo: Grupo }) {
  const { data: grupos = [] } = useGrupos();
  const accion = useAccion();
  const qc = useQueryClient();
  const [arrastrando, setArrastrando] = useState<TareaConEtiquetas | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
  );

  const subgrupos = grupos
    .filter((g) => g.padre_id === grupo.id && !g.archivado)
    .sort((a, b) => a.posicion - b.posicion);
  const columnas: Columna[] = [
    { id: grupo.id, nombre: "Sin sección", grupo: null },
    ...subgrupos.map((g) => ({ id: g.id, nombre: g.nombre, grupo: g })),
  ];

  const columnaDe = (d: { data: { current?: Record<string, unknown> } } | null) =>
    (d?.data.current?.columna as string | undefined) ?? null;

  function alEmpezar(e: DragStartEvent) {
    setArrastrando((e.active.data.current?.tarea as TareaConEtiquetas) ?? null);
  }

  function alPasar(e: DragOverEvent) {
    setSobre(columnaDe(e.over));
  }

  async function alSoltar(e: DragEndEvent) {
    setArrastrando(null);
    setSobre(null);
    const origen = columnaDe(e.active);
    const destino = columnaDe(e.over);
    if (!origen || !destino || !e.over) return;
    const id = String(e.active.id);
    const pendientesDe = (col: string) =>
      (qc.getQueryData<TareaConEtiquetas[]>(claveColumna(col)) ?? []).filter((t) => !t.completada);
    const completadasDe = (col: string) =>
      (qc.getQueryData<TareaConEtiquetas[]>(claveColumna(col)) ?? []).filter((t) => t.completada);

    let orden: TareaConEtiquetas[];
    if (origen === destino) {
      if (e.active.id === e.over.id) return;
      const lista = pendientesDe(origen);
      const de = lista.findIndex((t) => t.id === id);
      const a = lista.findIndex((t) => t.id === e.over!.id);
      if (de < 0 || a < 0) return;
      orden = arrayMove(lista, de, a);
      qc.setQueryData(claveColumna(origen), [...orden, ...completadasDe(origen)]);
    } else {
      // Optimista: sale de la columna de origen y entra en la de destino donde se soltó
      const tarea = pendientesDe(origen).find((t) => t.id === id);
      if (!tarea) return;
      qc.setQueryData<TareaConEtiquetas[]>(claveColumna(origen), (l) => l?.filter((t) => t.id !== id));
      const lista = pendientesDe(destino);
      const i = lista.findIndex((t) => t.id === e.over!.id);
      orden = [...lista];
      orden.splice(i < 0 ? orden.length : i, 0, { ...tarea, grupo_id: destino });
      qc.setQueryData(claveColumna(destino), [...orden, ...completadasDe(destino)]);
      try {
        await accion("mover_tarea", { id, grupo_id: destino });
      } catch (err) {
        alert((err as Error).message);
        qc.invalidateQueries({ queryKey: ["tareas"] });
        return;
      }
    }
    await Promise.all(
      orden.map((t, i) =>
        t.posicion !== i ? accion("mover_tarea", { id: t.id, posicion: i }).catch(() => null) : null,
      ),
    );
    qc.invalidateQueries({ queryKey: ["tareas"] });
  }

  return (
    <DndContext
      sensors={sensores}
      collisionDetection={closestCorners}
      onDragStart={alEmpezar}
      onDragOver={alPasar}
      onDragEnd={alSoltar}
      onDragCancel={() => {
        setArrastrando(null);
        setSobre(null);
      }}
    >
      <div
        className="flex flex-col gap-3 px-4 pb-6 @lg:snap-x @lg:snap-mandatory @lg:flex-row @lg:items-start @lg:overflow-x-auto @lg:[scroll-padding-inline:16px]"
        aria-label={`Tablero de ${grupo.nombre}`}
      >
        {columnas.map((c) => (
          <ColumnaTablero
            key={c.id}
            ruta={ruta}
            columna={c}
            resaltada={Boolean(arrastrando) && sobre === c.id}
          />
        ))}
        <NuevaSeccion padreId={grupo.id} />
      </div>
      <DragOverlay>
        {arrastrando ? <TarjetaTablero tarea={arrastrando} flotando /> : null}
      </DragOverlay>
    </DndContext>
  );
}

function ColumnaTablero({
  ruta,
  columna,
  resaltada,
}: {
  ruta: Ruta;
  columna: Columna;
  resaltada: boolean;
}) {
  const { data: tareas = [], isLoading } = useTareas({ ...ruta, grupo: columna.id, etiqueta: null, vista: null });
  const accion = useAccion();
  const qc = useQueryClient();
  const [nuevo, setNuevo] = useState("");
  const [verCompletadas, setVerCompletadas] = useState(false);
  const { setNodeRef } = useDroppable({ id: `col:${columna.id}`, data: { columna: columna.id } });
  const pendientes = tareas.filter((t) => !t.completada);
  const completadas = tareas.filter((t) => t.completada);
  const g = columna.grupo;
  const punto = g && g.color !== "ninguno" ? COLOR[g.color].css : "var(--muted)";

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    const titulo = nuevo.trim();
    if (!titulo) return;
    setNuevo("");
    try {
      await accion("crear_tarea", { titulo, grupo_id: columna.id });
    } catch (err) {
      alert((err as Error).message);
    }
    qc.invalidateQueries({ queryKey: ["tareas"] });
  }

  async function alternar(t: TareaConEtiquetas) {
    qc.setQueryData<TareaConEtiquetas[]>(claveColumna(columna.id), (l) =>
      l?.map((x) => (x.id === t.id ? { ...x, completada: !t.completada } : x)),
    );
    try {
      await accion("completar_tarea", { id: t.id, completada: !t.completada });
    } catch (err) {
      alert((err as Error).message);
    }
    qc.invalidateQueries({ queryKey: ["tareas"] });
  }

  return (
    <section
      ref={setNodeRef}
      aria-label={columna.nombre}
      className={`flex w-full shrink-0 snap-start flex-col @lg:w-[300px] rounded-[20px] border bg-surface/80 p-2.5 transition-colors duration-150 ${
        resaltada ? "border-accent-line bg-accent-soft" : "border-line"
      }`}
    >
      <header className="flex min-h-9 items-center gap-2 px-1.5 pb-2">
        {g ? (
          <span className="h-2 w-2 shrink-0 rounded-[3px]" style={{ background: punto }} aria-hidden />
        ) : (
          <Inbox size={15} strokeWidth={2} className="shrink-0 text-muted" aria-hidden />
        )}
        <h3 className="min-w-0 flex-1 truncate text-[13px] font-semibold text-text-2">
          {g?.icono ? `${g.icono} ` : ""}
          {columna.nombre}
        </h3>
        <span className="rounded-md bg-surface-2 px-[7px] py-0.5 text-xs text-muted tabular-nums">
          {pendientes.length}
        </span>
        {g && (
          <button
            type="button"
            className="-my-1 -mr-1 grid h-11 w-11 shrink-0 place-items-center rounded-[10px] text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text"
            aria-label={`Abrir ${columna.nombre}`}
            title="Abrir como lista"
            onClick={() => navegar({ grupo: g.id })}
          >
            <ChevronRight size={16} strokeWidth={2} />
          </button>
        )}
      </header>

      <SortableContext items={pendientes.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <ul className="flex min-h-[64px] flex-col gap-2">
          {isLoading &&
            [0, 1].map((i) => <li key={i} className="tarjeta h-[52px] animate-pulse" aria-hidden />)}
          {!isLoading && pendientes.length === 0 && (
            <li className="grid min-h-[64px] place-items-center rounded-[14px] border border-dashed border-line-2 px-3 text-center text-xs text-muted">
              Arrastra tareas aquí o añade una abajo.
            </li>
          )}
          {pendientes.map((t) => (
            <TarjetaOrdenable key={t.id} tarea={t} columna={columna.id} onAlternar={() => alternar(t)} />
          ))}
        </ul>
      </SortableContext>

      <form onSubmit={crear} className="mt-2 flex items-center gap-1.5 rounded-[12px] px-1 focus-within:bg-surface-2">
        <Plus size={16} strokeWidth={2} className="ml-1.5 shrink-0 text-muted" aria-hidden />
        <input
          className="h-11 min-w-0 flex-1 bg-transparent text-base text-text outline-none placeholder:text-muted"
          placeholder="Añadir tarea"
          value={nuevo}
          onChange={(e) => setNuevo(e.target.value)}
          enterKeyHint="done"
          aria-label={`Nueva tarea en ${columna.nombre}`}
        />
      </form>

      {completadas.length > 0 && (
        <div className="mt-1">
          <button
            type="button"
            className="flex min-h-11 items-center gap-1.5 px-1.5 text-xs font-semibold text-muted"
            onClick={() => setVerCompletadas(!verCompletadas)}
            aria-expanded={verCompletadas}
          >
            {verCompletadas ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            Completadas
            <span className="tabular-nums">{completadas.length}</span>
          </button>
          {verCompletadas && (
            <ul className="flex flex-col gap-2">
              {completadas.map((t) => (
                <li key={t.id}>
                  <TarjetaTablero tarea={t} onAlternar={() => alternar(t)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function TarjetaOrdenable({
  tarea,
  columna,
  onAlternar,
}: {
  tarea: TareaConEtiquetas;
  columna: string;
  onAlternar: () => void;
}) {
  const s = useSortable({ id: tarea.id, data: { columna, tarea } });
  return (
    <li
      ref={s.setNodeRef}
      style={{ transform: CSS.Transform.toString(s.transform), transition: s.transition }}
      className={s.isDragging ? "opacity-40" : ""}
    >
      <TarjetaTablero tarea={tarea} onAlternar={onAlternar} arrastre={{ ...s.attributes, ...s.listeners }} />
    </li>
  );
}

/** Tarjeta de una tarea en el tablero (mismo estilo que las filas de la lista). */
function TarjetaTablero({
  tarea,
  onAlternar,
  arrastre,
  flotando,
}: {
  tarea: TareaConEtiquetas;
  onAlternar?: () => void;
  arrastre?: Record<string, unknown>;
  flotando?: boolean;
}) {
  const fecha = tarea.fecha_limite ? new Date(tarea.fecha_limite) : null;
  const hecha = tarea.completada;
  const vencida = fecha && !hecha && fecha < new Date();
  const deHoy = fecha && fecha.toDateString() === new Date().toDateString();
  // La lista ya muestra con quién se comparte; aquí solo lo que se compartió por separado
  const part = useParticipacion(tarea);
  const directa = part && !part.porLista ? part : null;
  return (
    <div
      style={tc(tarea.color)}
      className={`tarjeta relative flex gap-2.5 overflow-hidden py-[11px] pr-3 pl-2.5 transition-colors duration-150 hover:border-line-2 ${
        flotando ? "rotate-1 shadow-2xl" : ""
      }`}
    >
      <span
        className="absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-r-[3px]"
        style={{ background: "var(--tc)" }}
        aria-hidden
      />
      <div className="pt-px">
        <Casilla
          marcada={hecha}
          onCambio={onAlternar ?? (() => {})}
          etiqueta={hecha ? "Marcar pendiente" : "Completar"}
        />
      </div>
      <button
        type="button"
        className="flex min-w-0 flex-1 touch-manipulation flex-col items-start text-left"
        onClick={() => navegar({ tarea: tarea.id })}
        {...arrastre}
      >
        <span
          className={`w-full [overflow-wrap:anywhere] text-[14.5px] leading-[1.35] font-medium ${
            hecha ? "text-muted line-through decoration-line-2" : ""
          }`}
        >
          {tarea.titulo}
        </span>
        {!hecha && (fecha || tarea.asignado_a || tarea.creada_por_ia || tarea.repetir) && (
          <span className="mt-2 flex max-w-full flex-wrap gap-1.5">
            {fecha && (
              <span
                className={`chip ${
                  vencida ? "!bg-overdue-soft !text-overdue" : deHoy ? "!bg-accent-soft !text-accent-text" : ""
                }`}
              >
                <CalendarDays size={13} strokeWidth={2} />
                {formatearFecha(tarea.fecha_limite)}
              </span>
            )}
            {textoRepeticion(tarea.repetir, tarea.repetir_cada) && (
              <span className="chip" title="Se repite">
                <Repeat size={13} strokeWidth={2} />
                {textoRepeticion(tarea.repetir, tarea.repetir_cada)}
              </span>
            )}
            {tarea.asignado_a && (
              <span className="chip">
                <Users size={13} strokeWidth={2} />
                Asignada
              </span>
            )}
            {tarea.creada_por_ia && (
              <span className="chip" title="Creada por IA">
                <Sparkles size={12} strokeWidth={2} className="text-accent-text" />
                IA
              </span>
            )}
          </span>
        )}
      </button>
      {directa && (
        <span className={`shrink-0 self-center ${hecha ? "opacity-60" : ""}`}>
          {directa.tipo === "recibida" ? (
            <AvatarPersona
              id={directa.dueno?.id ?? tarea.dueno_id}
              texto={nombreDe(directa.dueno)}
              insignia
              tam={22}
              titulo={`Te la compartió ${nombreDe(directa.dueno)}`}
            />
          ) : (
            <PilaAvatares
              tam={22}
              max={2}
              personas={directa.personas.map((p) => ({ id: p.id, texto: nombreDe(p) }))}
            />
          )}
        </span>
      )}
    </div>
  );
}

/** Última columna: crear una sección (subgrupo tipo "seccion") dentro del grupo. */
function NuevaSeccion({ padreId }: { padreId: string }) {
  const accion = useAccion();
  const qc = useQueryClient();
  const [nombre, setNombre] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    const n = nombre.trim();
    if (!n) return;
    setError(null);
    setNombre("");
    try {
      await accion("crear_grupo", { nombre: n, tipo: "seccion", padre_id: padreId });
    } catch (err) {
      setError((err as Error).message);
    }
    qc.invalidateQueries({ queryKey: claves.grupos });
  }

  return (
    <form
      onSubmit={crear}
      className="flex w-full shrink-0 snap-start flex-col gap-2 rounded-[20px] border border-dashed border-line-2 p-2.5 @lg:w-[300px]"
    >
      <label className="etiqueta-seccion px-1.5 pt-1" htmlFor={`nueva-seccion-${padreId}`}>
        Nueva sección
      </label>
      <div className="flex items-center gap-1.5">
        <input
          id={`nueva-seccion-${padreId}`}
          className="campo min-w-0 flex-1"
          placeholder="Nombre de la sección"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          maxLength={80}
        />
        <button
          className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] bg-accent-soft text-accent-text transition duration-150 hover:brightness-110 disabled:opacity-50"
          aria-label="Crear sección"
          disabled={!nombre.trim()}
        >
          <Plus size={18} strokeWidth={2} />
        </button>
      </div>
      {error && (
        <p className="px-1.5 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
