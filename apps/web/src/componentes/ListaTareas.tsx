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
import { diaLocal, nuevoId, type Grupo, type TareaConEtiquetas } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Columns3,
  FolderOpen,
  GripVertical,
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
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { aIsoLocal, analizarTexto } from "@/lib/lenguajeNatural";
import { COLOR, tc } from "@/lib/colores";
import {
  claves,
  useAccion,
  useAlternarMiDia,
  useEtiquetas,
  useGrupos,
  useMapaCompartidos,
  useMiDia,
  useParticipacion,
  useSugerenciasMiDia,
  useTareas,
  type MotivoSugerencia,
} from "@/lib/datos";
import {
  extraerHash,
  hashActual,
  listaExacta,
  listasCompatibles,
  quitarHashActual,
} from "@/lib/hashLista";
import { esGrupoDeListas, NOMBRE_TIPO } from "@/lib/listas";
import { textoRepeticion } from "@/lib/repeticion";
import { navegar, type Ruta } from "@/lib/ruta";
import { useSesion } from "@/lib/sesion";
import { nombreCorto, nombreDe } from "@/lib/compartidas";
import { EVENTO_NUEVA_TAREA } from "@/lib/widgets";
import { DialogoGrupo } from "./DialogoGrupo";
import { MetaHoy } from "./MetaHoy";
import { NuevaTarea } from "./NuevaTarea";
import { TableroGrupo, useModoTablero } from "./TableroGrupo";
import { Anillo, AvatarPersona, Casilla, EsqueletoTareas, PilaAvatares, Vacio } from "./ui";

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
  compartidas: "Compartidas",
  todas: "Todas",
  estadisticas: "Estadísticas",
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
        <h1 className="titulo-display mt-1.5 line-clamp-2 text-[30px] leading-[1.05] break-words sm:text-[40px]">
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
  // Lista elegida con "#" (sin id = se crea al guardar la tarea)
  const [listaHash, setListaHash] = useState<{ id?: string; nombre: string } | null>(null);
  const [indiceSug, setIndiceSug] = useState(0);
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
  // Listas y "Sin lista" guardan el orden en la base (posicion); Hoy lo guarda en el equipo,
  // porque mezcla tareas de varias listas y no debe desordenarlas.
  const ordenHoyActivo = ruta.vista === "hoy" && !ruta.grupo && !ruta.etiqueta;
  const ordenable = Boolean(ruta.grupo || ruta.vista === "bandeja" || ordenHoyActivo);
  const [ordenHoy, setOrdenHoy] = useState<string[]>(() => leerOrdenHoy());
  const pendientesSinOrden = tareas.filter((t) => !t.completada);
  const pendientes = ordenHoyActivo
    ? ordenarSegun(pendientesSinOrden, ordenHoy)
    : pendientesSinOrden;
  const completadas = tareas.filter((t) => t.completada);
  const clave = claves.tareas(
    ruta.grupo ? `g:${ruta.grupo}` : ruta.etiqueta ? `e:${ruta.etiqueta}` : `v:${ruta.vista}`,
  );
  const grupo = grupos.find((g) => g.id === ruta.grupo);
  const etiqueta = etiquetas.find((e) => e.id === ruta.etiqueta);
  // Lista compartida: quién me la compartió o con quién la comparto (una vez, en la cabecera)
  const partLista = useParticipacion(
    grupo ? { id: "", dueno_id: grupo.dueno_id, grupo_id: grupo.id } : undefined,
  );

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
  const conAnillo = Boolean(
    ruta.grupo || ruta.etiqueta || ruta.vista === "bandeja" || ruta.vista === "compartidas",
  );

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

  // "#" en el título: sugerencias de listas
  const consultaHash = hashActual(nuevo);
  const sugLista = consultaHash !== null ? listasCompatibles(grupos, consultaHash) : [];
  const crearConHash =
    consultaHash && !listaExacta(grupos, consultaHash) ? consultaHash : null;
  const opcionesHash = [
    ...sugLista.map((g) => ({ id: g.id as string | undefined, nombre: g.nombre, color: g.color })),
    ...(crearConHash ? [{ id: undefined, nombre: crearConHash, color: "ninguno" as const }] : []),
  ];
  const menuHash = consultaHash !== null && opcionesHash.length > 0;

  function elegirLista(o: { id?: string; nombre: string }) {
    setListaHash({ id: o.id, nombre: o.nombre });
    setNuevo((v) => {
      const limpio = quitarHashActual(v);
      return limpio ? limpio + " " : "";
    });
    setIndiceSug(0);
  }

  function teclaEnTitulo(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!menuHash) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndiceSug((i) => (i + 1) % opcionesHash.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndiceSug((i) => (i - 1 + opcionesHash.length) % opcionesHash.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      elegirLista(opcionesHash[Math.min(indiceSug, opcionesHash.length - 1)]);
    } else if (e.key === "Escape") {
      setNuevo((v) => quitarHashActual(v));
    }
  }

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    // "#Nombre" escrito y no elegido del menú: se busca la lista o se crea
    const { titulo: t, lista } = extraerHash(nuevo.trim());
    let destino = listaHash;
    if (lista) {
      const g = listaExacta(grupos, lista);
      destino = g ? { id: g.id, nombre: g.nombre } : { nombre: lista };
    }
    if (!t) return;
    // Fecha en lenguaje natural ("Pagar luz el viernes a las 5pm")
    const nl = analizarTexto(t);
    const titulo = nl.titulo || t;
    setNuevo("");
    setListaHash(null);
    try {
      const extra = porDefecto();
      if (nl.fecha) extra.fecha_limite = aIsoLocal(nl.fecha, nl.hora);
      if (nl.repetir) {
        extra.repetir = nl.repetir;
        extra.repetir_cada = nl.repetirCada;
      }
      if (destino) {
        let id = destino.id;
        if (!id) {
          id = nuevoId();
          await accion("crear_grupo", { id, nombre: destino.nombre, tipo: "lista" });
          qc.invalidateQueries({ queryKey: claves.grupos });
        }
        extra.grupo_id = id;
      }
      const creada = await accion<{ id: string }>("crear_tarea", { titulo, ...extra });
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
    if (ordenHoyActivo) {
      const ids = orden.map((t) => t.id);
      guardarOrdenHoy(ids);
      setOrdenHoy(ids);
      return;
    }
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
    <div className={`@container mx-auto ${grupo && modoTablero ? "max-w-none" : "max-w-3xl"}`}>
      {/* Si no cabe, los botones bajan a otra línea en vez de cortar el título */}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 px-5 pt-2.5 pb-[18px]">
        <div className="min-w-[min(100%,14rem)] flex-1">
          <div className="etiqueta-seccion !text-xs">{antetitulo}</div>
          <h1 className="titulo-display mt-1.5 line-clamp-2 text-[30px] leading-[1.05] break-words @sm:text-[40px]">{titulo}</h1>
          {partLista && (
            <p className="mt-2.5 flex items-center gap-2 text-[13px] text-text-2">
              {partLista.tipo === "recibida" ? (
                <>
                  <AvatarPersona
                    id={partLista.dueno?.id ?? grupo!.dueno_id}
                    texto={nombreDe(partLista.dueno)}
                    insignia
                    tam={22}
                  />
                  Te la compartió {nombreDe(partLista.dueno)}
                  {partLista.rol === "lector" && <span className="text-muted">· solo lectura</span>}
                </>
              ) : (
                <>
                  <PilaAvatares
                    tam={22}
                    personas={partLista.personas.map((p) => ({ id: p.id, texto: nombreDe(p) }))}
                  />
                  Compartida con{" "}
                  {partLista.personas.length === 1
                    ? nombreDe(partLista.personas[0])
                    : `${partLista.personas.length} personas`}
                </>
              )}
            </p>
          )}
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
                  className={`grid h-11 w-11 place-items-center rounded-[10px] transition-colors duration-150 ${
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

      <div className="relative mx-4 mb-[18px]">
      <form
        onSubmit={crear}
        className="tarjeta flex min-h-[50px] items-center gap-2.5 pr-1.5 pl-2 transition focus-within:border-accent-line"
      >
        <button
          type="button"
          onClick={() => setHoja(nuevo)}
          aria-label="Nueva tarea con detalles"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:text-text"
        >
          <span className="grid h-6 w-6 place-items-center rounded-[7px] border-[1.5px] border-dashed border-line-2">
            <Plus size={14} strokeWidth={2} />
          </span>
        </button>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
          {listaHash && (
            <span className="chip !bg-accent-soft !text-accent-text max-w-full">
              <Hash size={13} strokeWidth={2} aria-hidden />
              <span className="truncate">{listaHash.nombre}</span>
              {!listaHash.id && <span className="text-[11px] font-normal opacity-80">nueva</span>}
              <button
                type="button"
                className="-my-[10px] -mr-3 grid h-11 w-11 shrink-0 place-items-center"
                aria-label={`Quitar lista ${listaHash.nombre}`}
                onClick={() => setListaHash(null)}
              >
                <X size={13} strokeWidth={2} />
              </button>
            </span>
          )}
          <input
            className="h-9 min-w-[8rem] flex-1 bg-transparent text-base text-text outline-none placeholder:text-muted"
            placeholder={listaHash ? "Título de la tarea…" : "Añadir tarea… #lista"}
            value={nuevo}
            onChange={(e) => {
              setNuevo(e.target.value);
              setIndiceSug(0);
            }}
            onKeyDown={teclaEnTitulo}
            enterKeyHint="done"
            aria-label="Título de la nueva tarea"
            role="combobox"
            aria-expanded={menuHash}
            aria-controls="menu-hash-listas"
            aria-autocomplete="list"
            autoComplete="off"
          />
        </div>
        <button
          type="button"
          onClick={() => navegar({ chat: true })}
          aria-label="Crear con el asistente"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] bg-accent-soft text-accent-text transition hover:brightness-110"
        >
          <Sparkles size={20} strokeWidth={1.8} />
        </button>
      </form>
      {menuHash && (
        <ul
          id="menu-hash-listas"
          role="listbox"
          aria-label="Listas"
          className="animar-aparecer absolute inset-x-0 top-full z-30 mt-1.5 max-h-[min(18rem,40dvh)] overflow-y-auto rounded-[14px] border border-line-2 bg-sheet p-1 shadow-lg"
        >
          {opcionesHash.map((o, i) => (
            <li key={o.id ?? "nueva"} role="option" aria-selected={i === indiceSug}>
              <button
                type="button"
                // Antes que el blur del input, para no perder el foco al tocar
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => elegirLista(o)}
                className={`flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-3 text-left text-[15px] transition-colors duration-150 ${
                  i === indiceSug ? "bg-surface-2" : "hover:bg-surface-2"
                }`}
              >
                {o.id ? (
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                    style={{ background: o.color === "ninguno" ? "var(--muted)" : COLOR[o.color].css }}
                    aria-hidden
                  />
                ) : (
                  <Plus size={16} strokeWidth={2} className="shrink-0 text-accent-text" aria-hidden />
                )}
                <span className="min-w-0 flex-1 truncate">
                  {o.id ? o.nombre : <>Crear lista <b className="font-semibold">“{o.nombre}”</b></>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      </div>

      {ruta.vista === "hoy" && <MetaHoy />}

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
                    ordenable={ordenable}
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
  ordenable,
  enMiDia,
  onMiDia,
}: {
  tarea: TareaConEtiquetas;
  grupos: Grupo[];
  mostrarGrupo: boolean;
  onAlternar: () => void;
  /** Muestra la manija para arrastrar y cambiar el orden. */
  ordenable?: boolean;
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
  const { sesion } = useSesion();
  const uid = sesion?.user.id;
  const part = useParticipacion(tarea);
  const { data: mapa } = useMapaCompartidos();
  const persona = (id: string | null) => mapa?.personas.find((p) => p.id === id) ?? null;
  // En una tarea compartida ya hecha: quién la completó
  const completadaPor =
    hecha && part && tarea.completada_por
      ? tarea.completada_por === uid
        ? "ti"
        : nombreCorto(persona(tarea.completada_por))
      : null;
  const asignadaA = tarea.asignado_a
    ? tarea.asignado_a === uid
      ? "ti"
      : nombreCorto(persona(tarea.asignado_a))
    : null;
  const conMeta =
    fecha ||
    grupo ||
    mias.length > 0 ||
    tarea.asignado_a ||
    tarea.creada_por_ia ||
    tarea.repetir;

  return (
    <li
      ref={s.setNodeRef}
      style={{
        ...tc(tarea.color),
        transform: CSS.Transform.toString(s.transform),
        transition: s.transition,
      }}
      className={`fila-tarea tarjeta relative flex gap-3 overflow-hidden py-[13px] pr-3.5 pl-3 transition-colors duration-150 hover:border-line-2 ${
        s.isDragging ? "z-10 shadow-2xl" : ""
      }`}
    >
      <span
        className="absolute top-3 bottom-3 left-0 w-[3px] rounded-r-[3px]"
        style={{ background: "var(--tc)" }}
        aria-hidden
      />
      {ordenable && !tarea.completada && (
        <button
          type="button"
          ref={s.setActivatorNodeRef}
          {...s.attributes}
          {...s.listeners}
          aria-label={`Mover "${tarea.titulo}"`}
          title="Arrastra para cambiar el orden"
          className="-my-[13px] -mr-2 -ml-3 grid w-8 shrink-0 cursor-grab touch-none place-items-center self-stretch text-muted transition-colors duration-150 hover:text-text active:cursor-grabbing"
        >
          <GripVertical size={16} strokeWidth={2} aria-hidden />
        </button>
      )}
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
        {...(ordenable ? s.listeners : {})}
      >
        <span
          className={`w-full [overflow-wrap:anywhere] text-[15px] leading-[1.35] font-medium tracking-[-0.005em] ${
            hecha ? "text-muted line-through decoration-line-2" : ""
          }`}
        >
          {tarea.titulo}
        </span>
        {completadaPor && (
          <span className="mt-1 flex items-center gap-1 text-xs text-muted">
            <Check size={13} strokeWidth={2.2} aria-hidden />
            Completada por {completadaPor}
          </span>
        )}
        {conMeta && !hecha && (
          <span className="mt-[9px] flex max-w-full flex-wrap gap-1.5">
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
            {asignadaA && (
              <span className="chip">
                <Users size={14} strokeWidth={2} />
                {part ? `Asignada a ${asignadaA}` : "Asignada"}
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
      {/* En listas angostas avatares y sol van apilados, para dejarle sitio al título */}
      <div className="flex shrink-0 flex-col items-end justify-center gap-2 self-center @md:flex-row @md:items-center @md:gap-3">
        {part && !(part.porLista && !mostrarGrupo) && (
          <span
            className={`shrink-0 self-center ${hecha ? "opacity-60" : ""} ${onMiDia && !hecha ? "" : "pr-0.5"}`}
          >
            {part.tipo === "recibida" ? (
              <AvatarPersona
                id={part.dueno?.id ?? tarea.dueno_id}
                texto={nombreDe(part.dueno)}
                insignia
                tam={24}
                titulo={`Te la compartió ${nombreDe(part.dueno)}`}
              />
            ) : (
              <PilaAvatares
                tam={24}
                personas={part.personas.map((p) => ({ id: p.id, texto: nombreDe(p) }))}
              />
            )}
            <span className="sr-only">
              {part.tipo === "recibida"
                ? `Compartida por ${nombreDe(part.dueno)}`
                : `Compartida con ${part.personas.map(nombreDe).join(", ")}`}
            </span>
          </span>
        )}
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
      </div>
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

// ---------- Orden manual de "Hoy" (en el equipo, se reinicia cada día) ----------

const CLAVE_ORDEN_HOY = "prodo-orden-hoy";

function leerOrdenHoy(): string[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE_ORDEN_HOY) ?? "null");
    return g?.dia === diaLocal() && Array.isArray(g.ids) ? g.ids : [];
  } catch {
    return [];
  }
}

function guardarOrdenHoy(ids: string[]) {
  localStorage.setItem(CLAVE_ORDEN_HOY, JSON.stringify({ dia: diaLocal(), ids }));
}

/** Ordena según la lista de ids; las que no están quedan al final, en su orden original. */
function ordenarSegun<T extends { id: string }>(lista: T[], ids: string[]): T[] {
  if (ids.length === 0) return lista;
  const pos = new Map(ids.map((id, i) => [id, i]));
  return lista
    .map((t, i) => ({ t, k: pos.get(t.id) ?? ids.length + i }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.t);
}
