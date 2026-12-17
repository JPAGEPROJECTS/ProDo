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
import type { Grupo, TareaConEtiquetas } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock,
  Columns3,
  FolderOpen,
  Hash,
  Lightbulb,
  List,
  Pencil,
  Plus,
  Repeat,
  Sparkles,
  Sun,
  SunMedium,
  UserCheck,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { COLOR, tc } from "@/lib/colores";
import {
  claves,
  useAccion,
  useAlternarMiDia,
  useEtiquetas,
  useGrupos,
  useMiDia,
  useSugerenciasMiDia,
  useTareas,
  type MotivoSugerencia,
} from "@/lib/datos";
import { esGrupoDeListas, NOMBRE_TIPO } from "@/lib/listas";
import { textoRepeticion } from "@/lib/repeticion";
import { navegar, type Ruta } from "@/lib/ruta";
import { EVENTO_NUEVA_TAREA } from "@/lib/widgets";
import { DialogoGrupo } from "./DialogoGrupo";
import { NuevaTarea } from "./NuevaTarea";
import { TableroGrupo, useModoTablero } from "./TableroGrupo";
import { Anillo, Casilla, EsqueletoTareas, Vacio } from "./ui";

const hora = (d: Date) => d.toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" });
const mismoDia = (a: Date, b: Date) => a.toDateString() === b.toDateString();
function desplazar(dias: number) {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return d;
}

/** Texto corto para la fecha límite: "7:00 p. m.", "Ayer", "Mañana 3:00 p. m.", "mié 16 dic". */
export function formatearFecha(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  const finDia = d.getHours() === 23 && d.getMinutes() >= 59;
  if (mismoDia(d, new Date())) return finDia ? "Hoy" : hora(d);
  if (mismoDia(d, desplazar(-1))) return "Ayer";
  if (mismoDia(d, desplazar(1))) return finDia ? "Mañana" : `Mañana ${hora(d)}`;
  const dia = d.toLocaleDateString("es", { weekday: "short", day: "numeric", month: "short" });
  return finDia ? dia : `${dia}, ${hora(d)}`;
}

function etiquetaDia(iso: string) {
  const d = new Date(iso);
  if (mismoDia(d, desplazar(1))) return "Mañana";
  const t = d.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "short" });
  return t[0].toUpperCase() + t.slice(1);
}

const NOMBRE_VISTA = {
  hoy: "Hoy",
  proximas: "Próximas",
  asignadas: "Asignadas a mí",
  bandeja: "Sin lista",
  todas: "Todas",
} as const;


interface Seccion {
  id: string;
  titulo: string;
  aviso?: boolean;
  tareas: TareaConEtiquetas[];
}

export function ListaTareas({ ruta }: { ruta: Ruta }) {
  const { data: grupos = [] } = useGrupos();
  const grupo = grupos.find((g) => g.id === ruta.grupo);
  // Un grupo de listas no tiene tareas: se muestran sus listas (llega aquí desde un enlace viejo)
  if (grupo && esGrupoDeListas(grupo)) return <VistaGrupoDeListas grupo={grupo} grupos={grupos} />;
  return <ListaDeTareas ruta={ruta} />;
}

function VistaGrupoDeListas({ grupo, grupos }: { grupo: Grupo; grupos: Grupo[] }) {
  const listas = grupos
    .filter((g) => g.padre_id === grupo.id && !g.archivado)
    .sort((a, b) => a.posicion - b.posicion);
  return (
    <div className="mx-auto max-w-3xl">
      <div className="px-5 pt-2.5 pb-[18px]">
        <div className="etiqueta-seccion !text-xs">Grupo</div>
        <h1 className="titulo-display mt-1.5 line-clamp-2 text-[40px] leading-[1.05] break-words">
          {grupo.nombre}
        </h1>
      </div>
      {listas.length === 0 ? (
        <div className="mx-4 flex flex-col items-center gap-2 rounded-[14px] border border-dashed border-line-2 px-6 py-10 text-center">
          <FolderOpen size={24} strokeWidth={1.8} className="text-muted" />
          <p className="text-[15px] font-medium">Este grupo aún no tiene listas</p>
          <p className="text-[13px] text-muted">Arrastra una lista sobre el grupo en la barra lateral, o créala con el + del grupo.</p>
        </div>
      ) : (
        <div className="tarjeta mx-4 overflow-hidden">
          {listas.map((l) => (
            <button
              key={l.id}
              className="flex min-h-[52px] w-full items-center gap-3 border-b border-line px-4 text-left text-[15px] font-medium transition-colors duration-150 last:border-b-0 hover:bg-surface-2"
              onClick={() => navegar({ grupo: l.id })}
            >
              {l.icono ? (
                <span className="grid w-5 place-items-center">{l.icono}</span>
              ) : (
                <List
                  size={20}
                  strokeWidth={1.8}
                  style={{ color: l.color === "ninguno" ? "var(--muted)" : COLOR[l.color].css }}
                />
              )}
              <span className="min-w-0 flex-1 truncate">{l.nombre}</span>
              <ChevronRight size={18} strokeWidth={1.8} className="text-muted" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ListaDeTareas({ ruta }: { ruta: Ruta }) {
  const { data: tareas = [], isLoading, error } = useTareas(ruta);
  const { data: grupos = [] } = useGrupos();
  const { data: etiquetas = [] } = useEtiquetas();
  const accion = useAccion();
  const qc = useQueryClient();
  const [nuevo, setNuevo] = useState("");
  const [hoja, setHoja] = useState<string | null>(null);
  const [verCompletadas, setVerCompletadas] = useState(false);
  // El widget "Nueva tarea" de Android abre la hoja de tarea nueva
  useEffect(() => {
    const abrir = () => setHoja("");
    window.addEventListener(EVENTO_NUEVA_TAREA, abrir);
    return () => window.removeEventListener(EVENTO_NUEVA_TAREA, abrir);
  }, []);
  const [editarGrupo, setEditarGrupo] = useState(false);
  const [modoTablero, setModoTablero] = useModoTablero(ruta.grupo);
  const miDia = useMiDia();
  const alternarMiDia = useAlternarMiDia();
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
  const grupo = grupos.find((g) => g.id === ruta.grupo);
  const etiqueta = etiquetas.find((e) => e.id === ruta.etiqueta);

  // Encabezado
  const titulo = grupo
    ? `${grupo.icono ? grupo.icono + " " : ""}${grupo.nombre}`
    : etiqueta
      ? `#${etiqueta.nombre}`
      : NOMBRE_VISTA[ruta.vista ?? "hoy"];
  const fecha = new Date()
    .toLocaleDateString("es", { weekday: "long", day: "numeric", month: "short" })
    .replace(",", "")
    .replace(/^(\S+) /, "$1 · ");
  const antetitulo = grupo
    ? NOMBRE_TIPO[grupo.tipo]
    : etiqueta
      ? "Etiqueta"
      : ruta.vista === "hoy"
        ? fecha
        : `${pendientes.length} pendientes`;
  // El anillo solo se muestra donde la lista incluye las completadas
  const conAnillo = Boolean(ruta.grupo || ruta.etiqueta || ruta.vista === "bandeja");

  // Secciones según la vista
  let secciones: Seccion[];
  if (ruta.vista === "hoy") {
    const ahora = new Date();
    secciones = [
      {
        id: "vencidas",
        titulo: "Vencidas",
        aviso: true,
        tareas: pendientes.filter((t) => t.fecha_limite && new Date(t.fecha_limite) < ahora),
      },
      {
        id: "hoy",
        titulo: "Hoy",
        tareas: pendientes.filter((t) => !t.fecha_limite || new Date(t.fecha_limite) >= ahora),
      },
    ];
  } else if (ruta.vista === "proximas") {
    const porDia = new Map<string, TareaConEtiquetas[]>();
    for (const t of pendientes) {
      const k = new Date(t.fecha_limite!).toDateString();
      porDia.set(k, [...(porDia.get(k) ?? []), t]);
    }
    secciones = [...porDia.values()].map((l) => ({
      id: l[0].fecha_limite!,
      titulo: etiquetaDia(l[0].fecha_limite!),
      tareas: l,
    }));
  } else {
    // Las fijadas van arriba, en su propia sección
    const fijadas = pendientes.filter((t) => t.fijada);
    secciones = fijadas.length
      ? [
          { id: "fijadas", titulo: "Fijadas", tareas: fijadas },
          { id: "otras", titulo: "Otras", tareas: pendientes.filter((t) => !t.fijada) },
        ]
      : [{ id: "pendientes", titulo: "Pendientes", tareas: pendientes }];
  }
  secciones = secciones.filter((s) => s.tareas.length > 0);

  // Valores por defecto para crear en la vista actual
  function porDefecto(): Record<string, unknown> {
    const extra: Record<string, unknown> = {};
    if (ruta.grupo) extra.grupo_id = ruta.grupo;
    if (ruta.vista === "hoy") {
      const d = new Date();
      d.setHours(23, 59, 0, 0);
      extra.fecha_limite = d.toISOString();
    }
    return extra;
  }

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    const t = nuevo.trim();
    if (!t) return;
    setNuevo("");
    try {
      const creada = await accion<{ id: string }>("crear_tarea", { titulo: t, ...porDefecto() });
      if (ruta.etiqueta)
        await accion("etiquetar_tarea", { tarea_id: creada.id, etiqueta: ruta.etiqueta });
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
    <div className={`mx-auto ${grupo && modoTablero ? "max-w-none" : "max-w-3xl"}`}>
      {/* Si no cabe, los botones bajan a otra línea en vez de cortar el título */}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 px-5 pt-2.5 pb-[18px]">
        <div className="min-w-[min(100%,14rem)] flex-1">
          <div className="etiqueta-seccion !text-xs">{antetitulo}</div>
          <h1 className="titulo-display mt-1.5 line-clamp-2 text-[40px] leading-[1.05] break-words">{titulo}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {conAnillo && tareas.length > 0 && (
            <Anillo hechas={completadas.length} total={tareas.length} />
          )}
          {grupo && (
            <div className="flex rounded-[12px] border border-line p-0.5" role="group" aria-label="Ver como">
              {(
                [
                  [false, "Lista", List],
                  [true, "Tablero", Columns3],
                ] as const
              ).map(([valor, texto, Icono]) => (
                <button
                  key={texto}
                  type="button"
                  aria-pressed={modoTablero === valor}
                  aria-label={`Ver como ${texto.toLowerCase()}`}
                  title={texto}
                  onClick={() => setModoTablero(valor)}
                  className={`grid h-10 w-10 place-items-center rounded-[10px] transition-colors duration-150 ${
                    modoTablero === valor ? "bg-surface-2 text-text" : "text-muted hover:text-text"
                  }`}
                >
                  <Icono size={18} strokeWidth={1.8} />
                </button>
              ))}
            </div>
          )}
          {grupo && (
            <button
              type="button"
              className="boton-icono border border-line"
              aria-label={`Editar lista ${grupo.nombre}`}
              title="Editar, compartir, archivar o borrar la lista"
              onClick={() => setEditarGrupo(true)}
            >
              <Pencil size={18} strokeWidth={1.8} />
            </button>
          )}
        </div>
      </div>
      {editarGrupo && grupo && (
        <DialogoGrupo grupo={grupo} padreId={grupo.padre_id} onCerrar={() => setEditarGrupo(false)} />
      )}

      {grupo && modoTablero ? (
        <TableroGrupo ruta={ruta} grupo={grupo} />
      ) : (
      <>

      <form
        onSubmit={crear}
        className="tarjeta mx-4 mb-[18px] flex h-[50px] items-center gap-2.5 pr-1.5 pl-2 transition focus-within:border-accent-line"
      >
        <button
          type="button"
          onClick={() => setHoja(nuevo)}
          aria-label="Nueva tarea con detalles"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted hover:text-text"
        >
          <span className="grid h-6 w-6 place-items-center rounded-[7px] border-[1.5px] border-dashed border-line-2">
            <Plus size={14} strokeWidth={2} />
          </span>
        </button>
        <input
          className="h-full min-w-0 flex-1 bg-transparent text-base text-text outline-none placeholder:text-muted"
          placeholder="Añadir tarea…"
          value={nuevo}
          onChange={(e) => setNuevo(e.target.value)}
          enterKeyHint="done"
          aria-label="Título de la nueva tarea"
        />
        <button
          type="button"
          onClick={() => navegar({ chat: true })}
          aria-label="Crear con el asistente"
          className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[10px] bg-accent-soft text-accent-text transition hover:brightness-110"
        >
          <Sparkles size={20} strokeWidth={1.8} />
        </button>
      </form>

      {isLoading && <EsqueletoTareas />}
      {error && (
        <p className="mx-4 rounded-xl bg-overdue-soft p-4 text-sm text-overdue">
          No pude cargar las tareas: {(error as Error).message}
        </p>
      )}
      {!isLoading && !error && pendientes.length === 0 && (
        <Vacio
          icono={<SunMedium size={22} strokeWidth={1.8} />}
          titulo={completadas.length ? "Todo hecho por aquí" : "Nada pendiente"}
          texto={
            ruta.vista === "hoy"
              ? "Escribe arriba para añadir una tarea, o toca el sol en cualquier tarea de tus listas para traerla a Hoy."
              : "Escribe arriba para añadir una tarea, o pídesela al asistente."
          }
        />
      )}

      <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={soltar}>
        <SortableContext
          items={pendientes.map((t) => t.id)}
          strategy={verticalListSortingStrategy}
          disabled={!ordenable}
        >
          {secciones.map((s) => (
            <section key={s.id} aria-label={s.titulo}>
              <div
                className={`mx-5 mt-1 mb-2.5 items-center justify-between ${s.id === "pendientes" ? "hidden" : "flex"}`}
              >
                <h3
                  className={`text-[13px] font-semibold ${s.aviso ? "text-overdue" : "text-text-2"}`}
                >
                  {s.titulo}
                </h3>
                <span className="rounded-md bg-surface-2 px-[7px] py-0.5 text-xs text-muted tabular-nums">
                  {s.tareas.length}
                </span>
              </div>
              <ul className="mb-5 flex flex-col gap-2 px-3">
                {s.tareas.map((t) => (
                  <FilaTarea
                    key={t.id}
                    tarea={t}
                    grupos={grupos}
                    mostrarGrupo={!ruta.grupo}
                    onAlternar={() => alternar(t)}
                    enMiDia={miDia.ids.has(t.id)}
                    onMiDia={() => alternarMiDia(t.id, !miDia.ids.has(t.id))}
                  />
                ))}
              </ul>
            </section>
          ))}
        </SortableContext>
      </DndContext>

      {ruta.vista === "hoy" && !isLoading && (
        <Sugerencias
          enHoy={new Set(tareas.map((t) => t.id))}
          abiertoInicial={pendientes.length === 0}
          onAgregar={(id) => alternarMiDia(id, true)}
        />
      )}

      {completadas.length > 0 && (
        <section className="mb-5">
          <button
            className="mx-3 flex min-h-11 items-center gap-1.5 px-2 text-[13px] font-semibold text-muted"
            onClick={() => setVerCompletadas(!verCompletadas)}
            aria-expanded={verCompletadas}
          >
            {verCompletadas ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            Completadas
            <span className="rounded-md bg-surface-2 px-[7px] py-0.5 text-xs tabular-nums">
              {completadas.length}
            </span>
          </button>
          {verCompletadas && (
            <ul className="flex flex-col gap-2 px-3">
              {completadas.map((t) => (
                <FilaTarea
                  key={t.id}
                  tarea={t}
                  grupos={grupos}
                  mostrarGrupo={!ruta.grupo}
                  onAlternar={() => alternar(t)}
                />
              ))}
            </ul>
          )}
        </section>
      )}

      </>
      )}

      {hoja !== null && (
        <NuevaTarea
          tituloInicial={hoja}
          grupoInicial={ruta.grupo}
          conFechaHoy={ruta.vista === "hoy"}
          onCerrar={(creada) => {
            setHoja(null);
            if (creada) setNuevo("");
          }}
        />
      )}
    </div>
  );
}

function FilaTarea({
  tarea,
  grupos,
  mostrarGrupo,
  onAlternar,
  enMiDia,
  onMiDia,
}: {
  tarea: TareaConEtiquetas;
  grupos: Grupo[];
  mostrarGrupo: boolean;
  onAlternar: () => void;
  /** Solo en pendientes: botón de sol para "Mi día". */
  enMiDia?: boolean;
  onMiDia?: () => void;
}) {
  const s = useSortable({ id: tarea.id });
  const { data: etiquetas = [] } = useEtiquetas();
  const mias = etiquetas.filter((e) =>
    tarea.tarea_etiquetas?.some((te) => te.etiqueta_id === e.id),
  );
  const grupo = mostrarGrupo ? grupos.find((g) => g.id === tarea.grupo_id) : undefined;
  const fecha = tarea.fecha_limite ? new Date(tarea.fecha_limite) : null;
  const vencida = fecha && !tarea.completada && fecha < new Date();
  const deHoy = fecha && mismoDia(fecha, new Date());
  const hecha = tarea.completada;
  const conMeta =
    fecha || grupo || mias.length > 0 || tarea.asignado_a || tarea.creada_por_ia || tarea.repetir;

  return (
    <li
      ref={s.setNodeRef}
      style={{
        ...tc(tarea.color),
        transform: CSS.Transform.toString(s.transform),
        transition: s.transition,
      }}
      className={`tarjeta relative flex gap-3 overflow-hidden py-[13px] pr-3.5 pl-3 transition-colors duration-150 hover:border-line-2 ${
        s.isDragging ? "z-10 shadow-2xl" : ""
      }`}
    >
      <span
        className="absolute top-3 bottom-3 left-0 w-[3px] rounded-r-[3px]"
        style={{ background: "var(--tc)" }}
        aria-hidden
      />
      <div className="pt-px">
        <Casilla
          marcada={hecha}
          onCambio={onAlternar}
          etiqueta={hecha ? "Marcar pendiente" : "Completar"}
        />
      </div>
      <button
        className="flex min-w-0 flex-1 touch-manipulation flex-col items-start text-left"
        onClick={() => navegar({ tarea: tarea.id })}
        {...s.attributes}
        {...s.listeners}
      >
        <span
          className={`w-full text-[15px] leading-[1.35] font-medium tracking-[-0.005em] ${
            hecha ? "text-muted line-through decoration-line-2" : ""
          }`}
        >
          {tarea.titulo}
        </span>
        {conMeta && !hecha && (
          <span className="mt-[9px] flex flex-wrap gap-1.5">
            {fecha && (
              <span
                className={`chip ${
                  vencida
                    ? "!bg-overdue-soft !text-overdue"
                    : deHoy
                      ? "!bg-accent-soft !text-accent-text"
                      : ""
                }`}
              >
                {deHoy && !vencida ? (
                  <Clock size={14} strokeWidth={2} />
                ) : (
                  <CalendarDays size={14} strokeWidth={2} />
                )}
                {formatearFecha(tarea.fecha_limite)}
              </span>
            )}
            {grupo && (
              <span className="chip">
                <span
                  className="h-[7px] w-[7px] rounded-[2px]"
                  style={{
                    background: grupo.color === "ninguno" ? "var(--muted)" : COLOR[grupo.color].css,
                  }}
                />
                {grupo.nombre}
              </span>
            )}
            {textoRepeticion(tarea.repetir, tarea.repetir_cada) && (
              <span className="chip" title="Se repite">
                <Repeat size={14} strokeWidth={2} />
                {textoRepeticion(tarea.repetir, tarea.repetir_cada)}
              </span>
            )}
            {tarea.asignado_a && (
              <span className="chip">
                <Users size={14} strokeWidth={2} />
                Asignada
              </span>
            )}
            {mias.map((e) => (
              <span key={e.id} className="chip">
                <Hash
                  size={13}
                  strokeWidth={2}
                  style={{ color: e.color === "ninguno" ? undefined : COLOR[e.color].css }}
                />
                {e.nombre}
              </span>
            ))}
            {tarea.creada_por_ia && (
              <span className="chip" title="Creada por IA">
                <Sparkles size={13} strokeWidth={2} className="text-accent-text" />
                IA
              </span>
            )}
          </span>
        )}
      </button>
      {onMiDia && !hecha && (
        <button
          type="button"
          onClick={onMiDia}
          aria-label={enMiDia ? "Quitar de Mi día" : "Agregar a Mi día"}
          aria-pressed={enMiDia}
          title={enMiDia ? "Quitar de Mi día" : "Agregar a Mi día"}
          className={`-my-2 -mr-2 grid h-11 w-11 shrink-0 place-items-center self-center rounded-[10px] transition-colors duration-150 ${
            enMiDia ? "text-accent-text hover:bg-accent-soft" : "text-muted hover:bg-surface-2 hover:text-text"
          }`}
        >
          <Sun size={20} strokeWidth={enMiDia ? 2.2 : 1.8} />
        </button>
      )}
    </li>
  );
}

const MOTIVO: Record<MotivoSugerencia, { texto: string; Icono: typeof Clock }> = {
  ayer: { texto: "Quedó de ayer", Icono: SunMedium },
  pronto: { texto: "Vence pronto", Icono: CalendarDays },
  asignada: { texto: "Asignada a ti", Icono: UserCheck },
};

/** Panel de sugerencias para "Mi día" dentro de Hoy. */
function Sugerencias({
  enHoy,
  abiertoInicial,
  onAgregar,
}: {
  enHoy: Set<string>;
  abiertoInicial: boolean;
  onAgregar: (id: string) => void;
}) {
  const [abierto, setAbierto] = useState(abiertoInicial);
  const { data = [], isLoading } = useSugerenciasMiDia(true);
  const lista = data.filter((s) => !enHoy.has(s.tarea.id)).slice(0, 8);
  if (!isLoading && lista.length === 0) return null;

  return (
    <section className="mb-5" aria-label="Sugerencias para Mi día">
      <button
        className="mx-3 flex min-h-11 items-center gap-1.5 px-2 text-[13px] font-semibold text-text-2"
        onClick={() => setAbierto(!abierto)}
        aria-expanded={abierto}
      >
        {abierto ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        <Lightbulb size={15} strokeWidth={2} className="text-accent-text" />
        Sugerencias para hoy
        {!isLoading && (
          <span className="rounded-md bg-surface-2 px-[7px] py-0.5 text-xs text-muted tabular-nums">
            {lista.length}
          </span>
        )}
      </button>
      {abierto && (
        <ul className="flex flex-col gap-2 px-3">
          {isLoading && (
            <li className="tarjeta h-[58px] animate-pulse" aria-label="Cargando sugerencias" />
          )}
          {lista.map(({ tarea, motivo }) => {
            const { texto, Icono } = MOTIVO[motivo];
            return (
              <li
                key={tarea.id}
                className="tarjeta flex items-center gap-3 border-dashed py-2.5 pr-1.5 pl-3.5 transition-colors duration-150 hover:border-line-2"
              >
                <button
                  className="flex min-w-0 flex-1 flex-col items-start text-left"
                  onClick={() => navegar({ tarea: tarea.id })}
                >
                  <span className="w-full truncate text-[15px] font-medium">{tarea.titulo}</span>
                  <span className="mt-1 flex items-center gap-1 text-xs text-muted">
                    <Icono size={13} strokeWidth={2} />
                    {texto}
                    {motivo === "pronto" && tarea.fecha_limite && ` · ${formatearFecha(tarea.fecha_limite)}`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onAgregar(tarea.id)}
                  aria-label={`Agregar "${tarea.titulo}" a Mi día`}
                  title="Agregar a Mi día"
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] text-accent-text transition-colors duration-150 hover:bg-accent-soft"
                >
                  <Plus size={20} strokeWidth={2} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
