"use client";
import {
  DndContext,
  PointerSensor,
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
  GripVertical,
  Check,
  ArrowUpDown,
  Archive,
  ArchiveRestore,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  Hash,
  Inbox,
  List,
  ListChecks,
  MoreHorizontal,
  PictureInPicture2,
  Plus,
  BarChart3,
  Share2,
  SlidersHorizontal,
  Sun,
  UserCheck,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { COLOR } from "@/lib/colores";
import { claves, useAccion, useEtiquetas, useGrupos, usePerfil } from "@/lib/datos";
import { esGrupoDeListas } from "@/lib/listas";
import { abrirMiniVentana, useHayMiniVentana } from "@/lib/miniVentana";
import { navegar, useRuta, type Vista } from "@/lib/ruta";
import { useSesion } from "@/lib/sesion";
import { DialogoGrupo } from "./DialogoGrupo";
import { Avatar, Logo } from "./ui";

type Zona = "antes" | "dentro" | "despues";

const VISTAS: { id: Vista; nombre: string; Icono: typeof Sun }[] = [
  { id: "hoy", nombre: "Hoy", Icono: Sun },
  { id: "proximas", nombre: "Próximas", Icono: CalendarDays },
  { id: "asignadas", nombre: "Asignadas a mí", Icono: UserCheck },
  { id: "bandeja", nombre: "Sin lista", Icono: Inbox },
  { id: "compartidas", nombre: "Compartidas", Icono: Share2 },
  { id: "todas", nombre: "Todas las pendientes", Icono: ListChecks },
  { id: "estadisticas", nombre: "Estadísticas", Icono: BarChart3 },
];

const fila =
  "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium transition duration-150";
const filaOff = "text-text-2 hover:bg-surface-2";
const filaOn = "bg-surface-2 text-text";

type Edicion = { grupo: Grupo } | { nuevo: "lista" | "espacio"; padreId: string | null };

export function BarraLateral({ onAjustes }: { onAjustes: () => void }) {
  const { sesion } = useSesion();
  const { data: perfil } = usePerfil();
  const correo = sesion?.user.email ?? "";
  const uid = sesion?.user.id;
  const nombre = perfil?.nombre || correo.split("@")[0];
  const ruta = useRuta();
  const { data: grupos = [] } = useGrupos();
  const { data: etiquetas = [] } = useEtiquetas();
  // Las secciones son columnas del tablero de una lista: no salen en la barra
  const visibles = useMemo(() => grupos.filter((g) => g.tipo !== "seccion"), [grupos]);
  const arbol = useMemo(() => armarArbol(visibles), [visibles]);
  const [cerrados, setCerrados] = useState<Record<string, boolean>>({});
  const [editando, setEditando] = useState<Edicion | null>(null);
  const [destino, setDestino] = useState<{ id: string; zona: Zona } | null>(null);
  // Las listas solo se mueven en modo ordenar: así deslizar el menú nunca mueve nada
  const [ordenando, setOrdenando] = useState(false);
  const accion = useAccion();
  const qc = useQueryClient();
  const hayMiniVentana = useHayMiniVentana();
  const [errorMini, setErrorMini] = useState(false);

  async function abrirMini() {
    setErrorMini(false);
    try {
      await abrirMiniVentana();
    } catch {
      setErrorMini(true);
    }
  }

  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );

  /** Dónde caería lo que se arrastra. Una lista sobre un grupo entra; un grupo solo se reordena en la raíz. */
  function zonaDe(e: DragMoveEvent | DragEndEvent): { id: string; zona: Zona } | null {
    if (!e.over || e.over.id === e.active.id) return null;
    const movido = visibles.find((g) => g.id === e.active.id);
    let objetivo = visibles.find((g) => g.id === e.over!.id);
    if (!movido || !objetivo) return null;
    const inicio = e.activatorEvent as PointerEvent | TouchEvent;
    const y0 = "touches" in inicio ? (inicio.touches[0]?.clientY ?? 0) : inicio.clientY;
    const y = y0 + e.delta.y;
    const r = e.over.rect;
    const rel = (y - r.top) / r.height;
    if (esGrupoDeListas(movido)) {
      // Un grupo no entra en nada: si cae sobre una lista de otro grupo, se ubica junto a ese grupo
      if (objetivo.padre_id) objetivo = visibles.find((g) => g.id === objetivo!.padre_id) ?? objetivo;
      if (objetivo.id === movido.id) return null;
      return { id: objetivo.id, zona: rel < 0.5 ? "antes" : "despues" };
    }
    if (esGrupoDeListas(objetivo))
      return { id: objetivo.id, zona: rel < 0.25 ? "antes" : rel > 0.75 && cerrados[objetivo.id] ? "despues" : "dentro" };
    return { id: objetivo.id, zona: rel < 0.5 ? "antes" : "despues" };
  }

  async function soltar(e: DragEndEvent) {
    const d = zonaDe(e);
    setDestino(null);
    if (!d) return;
    const movido = visibles.find((g) => g.id === e.active.id);
    const objetivo = visibles.find((g) => g.id === d.id);
    if (!movido || !objetivo) return;
    try {
      if (d.zona === "dentro") {
        if (movido.padre_id === objetivo.id) return;
        const hijos = visibles.filter((g) => g.padre_id === objetivo.id);
        await accion("editar_grupo", {
          id: movido.id,
          padre_id: objetivo.id,
          posicion: Math.max(-1, ...hijos.map((h) => h.posicion)) + 1,
        });
        setCerrados((a) => ({ ...a, [objetivo.id]: false }));
      } else {
        // Si el padre del objetivo no es visible para mí (lista compartida), se ordena en la raíz
        const padre = visibles.some((g) => g.id === objetivo.padre_id) ? objetivo.padre_id : null;
        const hermanos = visibles
          .filter(
            (g) =>
              (visibles.some((p) => p.id === g.padre_id) ? g.padre_id : null) === padre &&
              g.id !== movido.id,
          )
          .sort((a, b) => a.posicion - b.posicion);
        const i = hermanos.findIndex((g) => g.id === objetivo.id) + (d.zona === "despues" ? 1 : 0);
        hermanos.splice(i, 0, movido);
        await Promise.all(
          hermanos.map((g, pos) =>
            g.id === movido.id
              ? accion("editar_grupo", {
                  id: g.id,
                  posicion: pos,
                  ...(movido.padre_id !== padre ? { padre_id: padre } : {}),
                })
              : g.posicion !== pos && g.dueno_id === uid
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

  const propsFila = {
    cerrados,
    alternar: (id: string) => setCerrados((a) => ({ ...a, [id]: !a[id] })),
    activo: ruta.grupo,
    destino,
    uid,
    ordenando,
    onEditar: (g: Grupo) => setEditando({ grupo: g }),
    onNuevaLista: (padreId: string) => setEditando({ nuevo: "lista", padreId }),
  };

  return (
    <nav className="flex h-full flex-col" aria-label="Navegación">
      <div className="flex items-center gap-2.5 px-5 pt-3 pb-[18px] [@media(max-height:560px)]:pt-1.5 [@media(max-height:560px)]:pb-2">
        <Logo />
        <b className="text-xl font-bold tracking-[-0.02em]">ProDo</b>
        {hayMiniVentana && (
          <button
            className="-mr-2 ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-muted transition duration-150 hover:bg-surface-2 hover:text-text"
            onClick={abrirMini}
            title="Abrir ProDo en una ventana pequeña, siempre visible"
          >
            <PictureInPicture2 size={16} strokeWidth={1.8} />
            Mini ventana
          </button>
        )}
      </div>
      {errorMini && (
        <p role="alert" className="mx-3 mb-2 text-[13px] leading-snug text-text-2">
          No se pudo abrir la mini ventana. Inténtalo de nuevo.
        </p>
      )}
      <button
        className="tarjeta mx-3 mb-3.5 flex shrink-0 items-center gap-[11px] p-3 text-left transition hover:border-line-2 [@media(max-height:560px)]:mb-2 [@media(max-height:560px)]:py-1.5"
        onClick={onAjustes}
        aria-label="Tu cuenta y ajustes"
      >
        <Avatar texto={nombre || correo} avatar={perfil?.avatar} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{nombre}</span>
          <span className="block truncate text-xs text-muted">{correo}</span>
        </span>
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-4">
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
                <span className="truncate">{v.nombre}</span>
              </button>
            );
          })}
        </div>

        <div className="mx-3 mt-4 mb-2 border-t border-line" />
        <div className="flex items-center justify-between pr-1">
          <div className="etiqueta-seccion px-3 pt-2 pb-2">Listas</div>
          {arbol.length > 0 && (
            <button
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition duration-150 ${ordenando ? "bg-accent-soft text-accent-text" : "text-muted hover:text-text"}`}
              aria-pressed={ordenando}
              onClick={() => setOrdenando(!ordenando)}
            >
              {ordenando ? <Check size={16} strokeWidth={2} /> : <ArrowUpDown size={16} strokeWidth={2} />}
              {ordenando ? "Listo" : "Ordenar"}
            </button>
          )}
        </div>
        <DndContext
          sensors={sensores}
          collisionDetection={pointerWithin}
          onDragMove={(e) => setDestino(zonaDe(e))}
          onDragEnd={soltar}
          onDragCancel={() => setDestino(null)}
        >
          {arbol.map((n) =>
            esGrupoDeListas(n) ? (
              <FilaGrupoDeListas key={n.id} nodo={n} {...propsFila} />
            ) : (
              <FilaLista key={n.id} lista={n} nivel={0} {...propsFila} />
            ),
          )}
        </DndContext>
        {arbol.length === 0 && (
          <p className="px-3 pt-1 pb-2 text-[13px] leading-snug text-muted">
            Crea una lista para juntar tareas, y un grupo para juntar listas.
          </p>
        )}
        <div className="mt-1.5 flex gap-1.5">
          <button
            className={`${fila} flex-1 border border-dashed border-line-2 text-muted hover:text-text-2`}
            onClick={() => setEditando({ nuevo: "lista", padreId: null })}
          >
            <Plus size={16} strokeWidth={2} />
            Nueva lista
          </button>
          <button
            className="grid min-h-11 w-11 shrink-0 place-items-center rounded-xl border border-dashed border-line-2 text-muted transition duration-150 hover:text-text-2"
            aria-label="Nuevo grupo de listas"
            title="Nuevo grupo de listas"
            onClick={() => setEditando({ nuevo: "espacio", padreId: null })}
          >
            <FolderPlus size={18} strokeWidth={1.8} />
          </button>
        </div>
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
                    className="mx-0.5 shrink-0"
                    style={{ color: e.color === "ninguno" ? "var(--muted)" : COLOR[e.color].css }}
                  />
                  <span className="truncate">{e.nombre}</span>
                </button>
              );
            })}
          </>
        )}
      </div>
      <div
        className="border-t border-line px-2.5 pt-3 [@media(max-height:560px)]:pt-1"
        style={{ paddingBottom: "max(8px, env(safe-area-inset-bottom))" }}
      >
        <button className={`${fila} ${filaOff}`} onClick={onAjustes}>
          <SlidersHorizontal size={20} strokeWidth={1.8} className="text-muted" />
          Ajustes
        </button>
      </div>
      {editando && (
        <DialogoGrupo
          grupo={"grupo" in editando ? editando.grupo : null}
          tipo={"nuevo" in editando ? editando.nuevo : undefined}
          padreId={"nuevo" in editando ? editando.padreId : null}
          onCerrar={() => setEditando(null)}
        />
      )}
    </nav>
  );
}

interface PropsFila {
  cerrados: Record<string, boolean>;
  alternar: (id: string) => void;
  activo: string | null;
  destino: { id: string; zona: Zona } | null;
  uid: string | undefined;
  ordenando: boolean;
  onEditar: (g: Grupo) => void;
  onNuevaLista: (padreId: string) => void;
}

function Marcas({ marca }: { marca: Zona | null }) {
  return (
    <>
      {marca === "antes" && <div className="absolute inset-x-2 -top-px h-0.5 bg-accent" />}
      {marca === "despues" && <div className="absolute inset-x-2 -bottom-px h-0.5 bg-accent" />}
    </>
  );
}

const botonFila =
  "grid h-11 w-9 shrink-0 place-items-center text-muted hover:text-text lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100";

type Arrastre = ReturnType<typeof useDraggable>;

function Asa({ arrastre, nombre }: { arrastre: Arrastre; nombre: string }) {
  return (
    <button
      className="grid h-11 w-11 shrink-0 cursor-grab touch-none place-items-center text-muted hover:text-text"
      {...arrastre.listeners}
      {...arrastre.attributes}
      aria-label={`Mover ${nombre}`}
    >
      <GripVertical size={18} strokeWidth={1.8} />
    </button>
  );
}

/** Una lista: se abre al tocarla y se arrastra (en modo ordenar) para moverla o meterla en un grupo. */
function FilaLista(props: PropsFila & { lista: NodoGrupo; nivel: number }) {
  const { lista, nivel, activo, destino, uid } = props;
  // Solo se arrastran mis listas: moverlas cambia el lugar para todos los que la comparten
  const arrastre = useDraggable({ id: lista.id, disabled: !props.ordenando || lista.dueno_id !== uid });
  const soltar = useDroppable({ id: lista.id });
  const marca = destino?.id === lista.id ? destino.zona : null;
  const activa = activo === lista.id;
  const compartida = lista.dueno_id !== uid;
  return (
    <div
      ref={(el) => {
        arrastre.setNodeRef(el);
        soltar.setNodeRef(el);
      }}
      className={`group relative flex min-h-11 items-center rounded-xl text-[15px] font-medium transition duration-150 ${
        activa ? "bg-surface-2 text-text" : "text-text-2 hover:bg-surface-2"
      } ${arrastre.isDragging ? "opacity-40" : ""}`}
      style={{ paddingLeft: nivel * 18 }}
    >
      <Marcas marca={marca} />
      <button
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 pl-3 text-left"
        onClick={() => navegar({ grupo: lista.id })}
        aria-current={activa ? "page" : undefined}
      >
        {lista.icono ? (
          <span className="grid w-5 shrink-0 place-items-center">{lista.icono}</span>
        ) : (
          <List
            size={20}
            strokeWidth={1.8}
            className="shrink-0"
            style={{ color: lista.color === "ninguno" ? "var(--muted)" : COLOR[lista.color].css }}
          />
        )}
        <span className="truncate">{lista.nombre}</span>
        {compartida && (
          <Users size={14} strokeWidth={2} className="shrink-0 text-muted" aria-label="Compartida contigo" />
        )}
      </button>
      {props.ordenando ? (
        !compartida && <Asa arrastre={arrastre} nombre={lista.nombre} />
      ) : (
        <button className={botonFila} aria-label={`Editar ${lista.nombre}`} onClick={() => props.onEditar(lista)}>
          <MoreHorizontal size={18} strokeWidth={1.8} />
        </button>
      )}
    </div>
  );
}

/** Un grupo de listas: se pliega al tocarlo y recibe listas que se le sueltan encima. */
function FilaGrupoDeListas(props: PropsFila & { nodo: NodoGrupo }) {
  const { nodo, cerrados, destino, uid } = props;
  const arrastre = useDraggable({ id: nodo.id, disabled: !props.ordenando || nodo.dueno_id !== uid });
  const soltar = useDroppable({ id: nodo.id });
  const abierto = !cerrados[nodo.id];
  const marca = destino?.id === nodo.id ? destino.zona : null;
  const { hijos, ...grupo } = nodo;
  const listas = hijos.filter((h) => !esGrupoDeListas(h));
  const Carpeta = abierto ? FolderOpen : Folder;
  return (
    <div className={arrastre.isDragging ? "opacity-40" : ""}>
      <div
        ref={(el) => {
          arrastre.setNodeRef(el);
          soltar.setNodeRef(el);
        }}
        className={`group relative flex min-h-11 items-center rounded-xl text-[15px] font-medium text-text-2 transition duration-150 hover:bg-surface-2 ${
          marca === "dentro" ? "ring-2 ring-accent" : ""
        }`}
      >
        <Marcas marca={marca} />
        <button
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 pl-3 text-left"
          onClick={() => props.alternar(nodo.id)}
          aria-expanded={abierto}
        >
          <Carpeta size={20} strokeWidth={1.8} className="shrink-0 text-muted" />
          <span className="truncate">{nodo.nombre}</span>
          {!abierto && listas.length > 0 && (
            <span className="rounded-md bg-surface-2 px-[7px] py-0.5 text-xs text-muted tabular-nums">
              {listas.length}
            </span>
          )}
          <ChevronDown
            size={16}
            strokeWidth={2}
            className={`ml-auto shrink-0 text-muted transition-transform duration-150 motion-reduce:transition-none ${abierto ? "" : "-rotate-90"}`}
          />
        </button>
        {props.ordenando ? (
          nodo.dueno_id === uid && <Asa arrastre={arrastre} nombre={nodo.nombre} />
        ) : (
          <>
            <button
              className={botonFila}
              aria-label={`Nueva lista en ${nodo.nombre}`}
              title="Nueva lista en este grupo"
              onClick={() => props.onNuevaLista(nodo.id)}
            >
              <Plus size={16} strokeWidth={1.8} />
            </button>
            <button className={botonFila} aria-label={`Editar grupo ${nodo.nombre}`} onClick={() => props.onEditar(grupo)}>
              <MoreHorizontal size={18} strokeWidth={1.8} />
            </button>
          </>
        )}
      </div>
      {abierto && (
        <div className="relative">
          {listas.length > 0 && (
            <div className="pointer-events-none absolute top-1 bottom-1 left-[21px] w-px bg-line" aria-hidden />
          )}
          {listas.map((l) => (
            <FilaLista key={l.id} {...props} lista={l} nivel={1} />
          ))}
          {listas.length === 0 && (
            <p className="py-2 pr-3 pl-[50px] text-[13px] text-muted">
              Arrastra listas aquí o toca + para crear una.
            </p>
          )}
        </div>
      )}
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
      (await accion<Grupo[]>("listar_grupos", { incluir_archivados: true })).filter(
        (g) => g.archivado && g.tipo !== "seccion",
      ),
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
