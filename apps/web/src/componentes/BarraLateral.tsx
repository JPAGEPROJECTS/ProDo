"use client";
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
} from "@dnd-kit/core";
import { armarArbol, type Grupo, type NodoGrupo } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { COLOR } from "@/lib/colores";
import { claves, useAccion, useEtiquetas, useGrupos } from "@/lib/datos";
import { navegar, useRuta, type Vista } from "@/lib/ruta";
import { Ajustes } from "./Ajustes";
import { DialogoGrupo } from "./DialogoGrupo";

type Zona = "antes" | "dentro" | "despues";

const VISTAS: { id: Vista; nombre: string; icono: string }[] = [
  { id: "hoy", nombre: "Hoy", icono: "📅" },
  { id: "proximas", nombre: "Próximas", icono: "🗓️" },
  { id: "asignadas", nombre: "Asignadas a mí", icono: "👤" },
  { id: "bandeja", nombre: "Sin grupo", icono: "📥" },
  { id: "todas", nombre: "Todas las pendientes", icono: "📋" },
];

export function BarraLateral() {
  const ruta = useRuta();
  const { data: grupos = [] } = useGrupos();
  const { data: etiquetas = [] } = useEtiquetas();
  const arbol = useMemo(() => armarArbol(grupos), [grupos]);
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const [editando, setEditando] = useState<Grupo | "nuevo" | null>(null);
  const [padreNuevo, setPadreNuevo] = useState<string | null>(null);
  const [ajustes, setAjustes] = useState(false);
  const [destino, setDestino] = useState<{ id: string; zona: Zona } | null>(null);
  const accion = useAccion();
  const qc = useQueryClient();

  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
  );

  function zonaDe(e: DragMoveEvent | DragEndEvent): { id: string; zona: Zona } | null {
    if (!e.over || e.over.id === e.active.id) return null;
    const inicio = e.activatorEvent as PointerEvent | TouchEvent;
    const y0 = "touches" in inicio ? (inicio.touches[0]?.clientY ?? 0) : inicio.clientY;
    const y = y0 + e.delta.y;
    const r = e.over.rect;
    const rel = (y - r.top) / r.height;
    return {
      id: String(e.over.id),
      zona: rel < 0.25 ? "antes" : rel > 0.75 ? "despues" : "dentro",
    };
  }

  async function soltar(e: DragEndEvent) {
    const d = zonaDe(e);
    setDestino(null);
    if (!d) return;
    const movido = grupos.find((g) => g.id === e.active.id);
    const objetivo = grupos.find((g) => g.id === d.id);
    if (!movido || !objetivo) return;
    // No soltar un grupo dentro de sus propios descendientes (la base también lo impide)
    let p: Grupo | undefined = objetivo;
    while (p) {
      if (p.id === movido.id) return;
      p = grupos.find((g) => g.id === p!.padre_id);
    }
    try {
      if (d.zona === "dentro") {
        const hijos = grupos.filter((g) => g.padre_id === objetivo.id);
        await accion("editar_grupo", {
          id: movido.id,
          padre_id: objetivo.id,
          posicion: Math.max(-1, ...hijos.map((h) => h.posicion)) + 1,
        });
        setAbiertos((a) => ({ ...a, [objetivo.id]: true }));
      } else {
        const hermanos = grupos
          .filter((g) => g.padre_id === objetivo.padre_id && g.id !== movido.id)
          .sort((a, b) => a.posicion - b.posicion);
        const i = hermanos.findIndex((g) => g.id === objetivo.id) + (d.zona === "despues" ? 1 : 0);
        hermanos.splice(i, 0, movido);
        await Promise.all(
          hermanos.map((g, pos) =>
            g.id === movido.id
              ? accion("editar_grupo", { id: g.id, padre_id: objetivo.padre_id, posicion: pos })
              : g.posicion !== pos
                ? accion("editar_grupo", { id: g.id, posicion: pos })
                : null,
          ),
        );
      }
    } catch (err) {
      alert((err as Error).message);
    } finally {
      qc.invalidateQueries({ queryKey: claves.grupos });
    }
  }

  return (
    <nav className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-4 py-3">
        <span className="text-xl">✅</span>
        <span className="text-lg font-bold">ProDo</span>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {VISTAS.map((v) => (
          <button
            key={v.id}
            onClick={() => navegar({ vista: v.id })}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${
              ruta.vista === v.id
                ? "bg-indigo-100 font-medium text-indigo-900 dark:bg-indigo-950 dark:text-indigo-100"
                : "hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
            }`}
          >
            <span>{v.icono}</span> {v.nombre}
          </button>
        ))}

        <div className="mt-5 mb-1 flex items-center justify-between px-3">
          <span className="text-xs font-semibold tracking-wide text-zinc-500 uppercase">
            Grupos
          </span>
          <button
            className="rounded px-2 text-lg text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800"
            aria-label="Nuevo grupo"
            onClick={() => {
              setPadreNuevo(null);
              setEditando("nuevo");
            }}
          >
            +
          </button>
        </div>
        <DndContext
          sensors={sensores}
          collisionDetection={pointerWithin}
          onDragMove={(e) => setDestino(zonaDe(e))}
          onDragEnd={soltar}
          onDragCancel={() => setDestino(null)}
        >
          {arbol.length === 0 && (
            <p className="px-3 py-2 text-sm text-zinc-500">Crea tu primer grupo con +</p>
          )}
          {arbol.map((n) => (
            <FilaGrupo
              key={n.id}
              nodo={n}
              nivel={0}
              abiertos={abiertos}
              alternar={(id) => setAbiertos((a) => ({ ...a, [id]: !(a[id] ?? true) }))}
              activo={ruta.grupo}
              destino={destino}
              onEditar={setEditando}
              onNuevoHijo={(id) => {
                setPadreNuevo(id);
                setEditando("nuevo");
              }}
            />
          ))}
        </DndContext>

        {etiquetas.length > 0 && (
          <>
            <div className="mt-5 mb-1 px-3 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
              Etiquetas
            </div>
            {etiquetas.map((e) => (
              <button
                key={e.id}
                onClick={() => navegar({ etiqueta: e.id })}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm ${
                  ruta.etiqueta === e.id
                    ? "bg-indigo-100 dark:bg-indigo-950"
                    : "hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
                }`}
              >
                <span className={`h-2.5 w-2.5 rounded-full ${COLOR[e.color].punto}`} /> #{e.nombre}
              </button>
            ))}
          </>
        )}
      </div>
      <div className="border-t border-zinc-200 p-2 dark:border-zinc-800">
        <button
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
          onClick={() => setAjustes(true)}
        >
          ⚙️ Ajustes
        </button>
      </div>
      {editando && (
        <DialogoGrupo
          grupo={editando === "nuevo" ? null : editando}
          padreId={padreNuevo}
          onCerrar={() => setEditando(null)}
        />
      )}
      {ajustes && <Ajustes onCerrar={() => setAjustes(false)} />}
    </nav>
  );
}

function FilaGrupo(props: {
  nodo: NodoGrupo;
  nivel: number;
  abiertos: Record<string, boolean>;
  alternar: (id: string) => void;
  activo: string | null;
  destino: { id: string; zona: Zona } | null;
  onEditar: (g: Grupo) => void;
  onNuevoHijo: (id: string) => void;
}) {
  const { nodo, nivel, abiertos, activo, destino } = props;
  const arrastre = useDraggable({ id: nodo.id });
  const soltar = useDroppable({ id: nodo.id });
  const abierto = abiertos[nodo.id] ?? true;
  const marca = destino?.id === nodo.id ? destino.zona : null;
  const { hijos, ...grupo } = nodo;

  return (
    <div className={arrastre.isDragging ? "opacity-40" : ""}>
      <div
        ref={(el) => {
          arrastre.setNodeRef(el);
          soltar.setNodeRef(el);
        }}
        className={`group relative flex items-center rounded-lg text-sm ${
          activo === nodo.id
            ? "bg-indigo-100 font-medium dark:bg-indigo-950"
            : "hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
        } ${marca === "dentro" ? "ring-2 ring-indigo-500" : ""}`}
        style={{ paddingLeft: 4 + nivel * 14 }}
      >
        {marca === "antes" && <div className="absolute inset-x-2 -top-px h-0.5 bg-indigo-500" />}
        {marca === "despues" && (
          <div className="absolute inset-x-2 -bottom-px h-0.5 bg-indigo-500" />
        )}
        <button
          className={`w-6 text-xs text-zinc-400 ${hijos.length ? "" : "invisible"}`}
          onClick={() => props.alternar(nodo.id)}
          aria-label={abierto ? "Contraer" : "Expandir"}
        >
          {abierto ? "▾" : "▸"}
        </button>
        <button
          className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left touch-none"
          {...arrastre.listeners}
          {...arrastre.attributes}
          onClick={() => navegar({ grupo: nodo.id })}
        >
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${COLOR[nodo.color].punto}`} />
          {nodo.icono && <span>{nodo.icono}</span>}
          <span className="truncate">{nodo.nombre}</span>
        </button>
        <button
          className="px-1.5 text-zinc-400 opacity-100 hover:text-zinc-700 lg:opacity-0 lg:group-hover:opacity-100"
          aria-label="Nuevo subgrupo"
          onClick={() => props.onNuevoHijo(nodo.id)}
        >
          +
        </button>
        <button
          className="px-1.5 text-zinc-400 opacity-100 hover:text-zinc-700 lg:opacity-0 lg:group-hover:opacity-100"
          aria-label="Editar grupo"
          onClick={() => props.onEditar(grupo)}
        >
          ⋯
        </button>
      </div>
      {abierto && hijos.map((h) => <FilaGrupo key={h.id} {...props} nodo={h} nivel={nivel + 1} />)}
    </div>
  );
}
