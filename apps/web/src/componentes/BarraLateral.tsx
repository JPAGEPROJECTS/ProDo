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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Hash,
  Inbox,
  ListChecks,
  MoreHorizontal,
  Plus,
  SlidersHorizontal,
  Sun,
  UserCheck,
} from "lucide-react";
import { useMemo, useState } from "react";
import { COLOR } from "@/lib/colores";
import { claves, useAccion, useEtiquetas, useGrupos, usePerfil } from "@/lib/datos";
import { navegar, useRuta, type Vista } from "@/lib/ruta";
import { useSesion } from "@/lib/sesion";
import { DialogoGrupo } from "./DialogoGrupo";
import { Avatar, Logo } from "./ui";

type Zona = "antes" | "dentro" | "despues";

const VISTAS: { id: Vista; nombre: string; Icono: typeof Sun }[] = [
  { id: "hoy", nombre: "Hoy", Icono: Sun },
  { id: "proximas", nombre: "Próximas", Icono: CalendarDays },
  { id: "asignadas", nombre: "Asignadas a mí", Icono: UserCheck },
  { id: "bandeja", nombre: "Sin grupo", Icono: Inbox },
  { id: "todas", nombre: "Todas las pendientes", Icono: ListChecks },
];

const fila =
  "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium transition duration-150";
const filaOff = "text-text-2 hover:bg-surface-2";
const filaOn = "bg-surface-2 text-text";

export function BarraLateral({ onAjustes }: { onAjustes: () => void }) {
  const { sesion } = useSesion();
  const { data: perfil } = usePerfil();
  const correo = sesion?.user.email ?? "";
  const nombre = perfil?.nombre || correo.split("@")[0];
  const ruta = useRuta();
  const { data: grupos = [] } = useGrupos();
  const { data: etiquetas = [] } = useEtiquetas();
  const arbol = useMemo(() => armarArbol(grupos), [grupos]);
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const [editando, setEditando] = useState<Grupo | "nuevo" | null>(null);
  const [padreNuevo, setPadreNuevo] = useState<string | null>(null);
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
    <nav className="flex h-full flex-col" aria-label="Navegación">
      <div className="flex items-center gap-2.5 px-5 pt-3 pb-[18px]">
        <Logo />
        <b className="text-xl font-bold tracking-[-0.02em]">ProDo</b>
      </div>
      <button
        className="tarjeta mx-3 mb-3.5 flex items-center gap-[11px] p-3 text-left transition hover:border-line-2"
        onClick={onAjustes}
        aria-label="Tu cuenta y ajustes"
      >
        <Avatar texto={nombre || correo} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{nombre}</span>
          <span className="block truncate text-xs text-muted">{correo}</span>
        </span>
      </button>
      <div className="flex-1 overflow-y-auto px-2.5 pb-4">
        <div className="flex flex-col gap-0.5">
          {VISTAS.map((v) => {
            const activo = ruta.vista === v.id;
            return (
              <button
                key={v.id}
                onClick={() => navegar({ vista: v.id })}
                aria-current={activo ? "page" : undefined}
                className={`${fila} ${activo ? filaOn : filaOff}`}
              >
                <v.Icono
                  size={20}
                  strokeWidth={1.8}
                  className={activo ? "text-accent-text" : "text-muted"}
                />
                {v.nombre}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between px-3 pt-[22px] pb-2">
          <span className="etiqueta-seccion">Grupos</span>
          <button
            className="-my-2 -mr-2 grid h-11 w-11 place-items-center"
            aria-label="Nuevo grupo"
            onClick={() => {
              setPadreNuevo(null);
              setEditando("nuevo");
            }}
          >
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-surface-2 text-text-2">
              <Plus size={14} strokeWidth={2} />
            </span>
          </button>
        </div>
        <DndContext
          sensors={sensores}
          collisionDetection={pointerWithin}
          onDragMove={(e) => setDestino(zonaDe(e))}
          onDragEnd={soltar}
          onDragCancel={() => setDestino(null)}
        >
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
        <button
          className={`${fila} mt-1.5 border border-dashed border-line-2 text-muted hover:text-text-2`}
          onClick={() => {
            setPadreNuevo(null);
            setEditando("nuevo");
          }}
        >
          <Plus size={16} strokeWidth={2} />
          Nuevo grupo
        </button>
        <GruposArchivados />

        {etiquetas.length > 0 && (
          <>
            <div className="etiqueta-seccion px-3 pt-[22px] pb-2">Etiquetas</div>
            {etiquetas.map((e) => {
              const activo = ruta.etiqueta === e.id;
              return (
                <button
                  key={e.id}
                  onClick={() => navegar({ etiqueta: e.id })}
                  aria-current={activo ? "page" : undefined}
                  className={`${fila} ${activo ? filaOn : filaOff}`}
                >
                  <Hash
                    size={16}
                    strokeWidth={2}
                    className="mx-0.5"
                    style={{ color: e.color === "ninguno" ? "var(--muted)" : COLOR[e.color].css }}
                  />
                  {e.nombre}
                </button>
              );
            })}
          </>
        )}
      </div>
      <div
        className="border-t border-line px-2.5 pt-3"
        style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}
      >
        <button className={`${fila} ${filaOff}`} onClick={onAjustes}>
          <SlidersHorizontal size={20} strokeWidth={1.8} className="text-muted" />
          Ajustes
        </button>
      </div>
      {editando && (
        <DialogoGrupo
          grupo={editando === "nuevo" ? null : editando}
          padreId={padreNuevo}
          onCerrar={() => setEditando(null)}
        />
      )}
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

  const activa = activo === nodo.id;
  return (
    <div className={arrastre.isDragging ? "opacity-40" : ""}>
      <div
        ref={(el) => {
          arrastre.setNodeRef(el);
          soltar.setNodeRef(el);
        }}
        className={`group relative flex min-h-11 items-center rounded-xl text-[15px] font-medium transition duration-150 ${
          activa ? "bg-surface-2 text-text" : "text-text-2 hover:bg-surface-2"
        } ${marca === "dentro" ? "ring-2 ring-accent" : ""}`}
        style={{ paddingLeft: nivel * 16 }}
      >
        {marca === "antes" && <div className="absolute inset-x-2 -top-px h-0.5 bg-accent" />}
        {marca === "despues" && <div className="absolute inset-x-2 -bottom-px h-0.5 bg-accent" />}
        <button
          className={`grid h-11 w-7 shrink-0 place-items-center text-muted ${hijos.length ? "" : "pointer-events-none"}`}
          onClick={() => props.alternar(nodo.id)}
          aria-label={hijos.length ? (abierto ? "Contraer" : "Expandir") : undefined}
          tabIndex={hijos.length ? 0 : -1}
        >
          {hijos.length > 0 ? (
            abierto ? (
              <ChevronDown size={14} strokeWidth={2} />
            ) : (
              <ChevronRight size={14} strokeWidth={2} />
            )
          ) : (
            <span
              className="h-2.5 w-2.5 rounded-[3px]"
              style={{
                background: nodo.color === "ninguno" ? "var(--muted)" : COLOR[nodo.color].css,
              }}
            />
          )}
        </button>
        <button
          className="flex min-h-11 min-w-0 flex-1 touch-none items-center gap-2 pl-1.5 text-left"
          {...arrastre.listeners}
          {...arrastre.attributes}
          onClick={() => navegar({ grupo: nodo.id })}
          aria-current={activa ? "page" : undefined}
        >
          {hijos.length > 0 && (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
              style={{
                background: nodo.color === "ninguno" ? "var(--muted)" : COLOR[nodo.color].css,
              }}
            />
          )}
          {nodo.icono && <span>{nodo.icono}</span>}
          <span className="truncate">{nodo.nombre}</span>
        </button>
        <button
          className="grid h-11 w-9 place-items-center text-muted hover:text-text lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100"
          aria-label={`Nuevo subgrupo en ${nodo.nombre}`}
          onClick={() => props.onNuevoHijo(nodo.id)}
        >
          <Plus size={16} strokeWidth={1.8} />
        </button>
        <button
          className="grid h-11 w-9 place-items-center text-muted hover:text-text lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100"
          aria-label={`Editar ${nodo.nombre}`}
          onClick={() => props.onEditar(grupo)}
        >
          <MoreHorizontal size={18} strokeWidth={1.8} />
        </button>
      </div>
      {abierto && hijos.map((h) => <FilaGrupo key={h.id} {...props} nodo={h} nivel={nivel + 1} />)}
    </div>
  );
}

/** Fila plegable con los grupos archivados y un botón para restaurar cada uno. */
function GruposArchivados() {
  const accion = useAccion();
  const qc = useQueryClient();
  const [abierto, setAbierto] = useState(false);
  const [restaurando, setRestaurando] = useState<string | null>(null);
  const { data: archivados = [], isLoading } = useQuery({
    queryKey: ["grupos", "archivados"],
    queryFn: async () =>
      (await accion<Grupo[]>("listar_grupos", { incluir_archivados: true })).filter((g) => g.archivado),
  });
  if (isLoading || archivados.length === 0) return null;

  async function restaurar(g: Grupo) {
    setRestaurando(g.id);
    try {
      await accion("archivar_grupo", { id: g.id, archivado: false });
    } catch (e) {
      alert((e as Error).message);
    }
    setRestaurando(null);
    qc.invalidateQueries({ queryKey: claves.grupos });
  }

  return (
    <div className="mt-1.5">
      <button
        className={`${fila} ${filaOff} text-muted`}
        onClick={() => setAbierto(!abierto)}
        aria-expanded={abierto}
      >
        <Archive size={16} strokeWidth={2} />
        <span className="flex-1">Archivados</span>
        <span className="rounded-md bg-surface-2 px-[7px] py-0.5 text-xs tabular-nums">
          {archivados.length}
        </span>
        {abierto ? <ChevronDown size={16} strokeWidth={2} /> : <ChevronRight size={16} strokeWidth={2} />}
      </button>
      {abierto &&
        archivados.map((g) => (
          <div key={g.id} className="flex min-h-11 items-center gap-2 rounded-xl pr-1 pl-10 text-[15px] text-text-2">
            <span className="min-w-0 flex-1 truncate">
              {g.icono && <span className="mr-1.5">{g.icono}</span>}
              {g.nombre}
            </span>
            <button
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text disabled:opacity-50"
              aria-label={`Restaurar ${g.nombre}`}
              title="Restaurar"
              disabled={restaurando === g.id}
              onClick={() => restaurar(g)}
            >
              <ArchiveRestore size={18} strokeWidth={1.8} />
            </button>
          </div>
        ))}
    </div>
  );
}
