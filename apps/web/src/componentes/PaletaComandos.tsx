"use client";
// Paleta de comandos (Ctrl/Cmd+K o "/") y atajos de teclado globales.
// Busca sobre la caché de TanStack Query: funciona sin conexión.
import { nuevoId, type Grupo, type Tarea } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Bell,
  CalendarDays,
  CircleCheck,
  Circle,
  CornerDownLeft,
  Folder,
  Inbox,
  Keyboard,
  List,
  ListChecks,
  Moon,
  Plus,
  Search,
  SearchX,
  Settings,
  Share2,
  Sparkles,
  Sun,
  Timer,
  UserCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ATAJOS, EVENTO_ABRIR_PALETA, escribiendo, nombreTecla, teclaDeEvento, type IdAtajo } from "@/lib/atajos";
import { coincidir, trozos, type Tramo } from "@/lib/busqueda";
import { COLOR } from "@/lib/colores";
import { useAccion, useGrupos } from "@/lib/datos";
import { aIsoLocal, analizarTexto, describirDeteccion } from "@/lib/lenguajeNatural";
import { esGrupoDeListas, NOMBRE_TIPO } from "@/lib/listas";
import { textoRepeticion } from "@/lib/repeticion";
import { navegar, useRuta, type Ruta, type Vista } from "@/lib/ruta";
import { abrirEnfoque } from "@/lib/enfoque";
import { esDeNoche, leerApariencia } from "@/lib/apariencia";
import { aplicarTema } from "@/lib/tema";
import { EVENTO_NUEVA_TAREA } from "@/lib/widgets";
import { AyudaAtajos, TECLA } from "./AyudaAtajos";

type TareaCache = Pick<Tarea, "id" | "titulo" | "grupo_id" | "completada" | "fecha_limite" | "color">;

interface Item {
  clave: string;
  titulo: string;
  subtitulo?: string;
  Icono: LucideIcon;
  /** Color del cuadrito (listas) */
  color?: string;
  tramos?: Tramo[];
  atajo?: string[];
  tachada?: boolean;
  ejecutar: () => void;
}

const RECIENTES = "prodo-paleta-recientes";
const leerRecientes = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(RECIENTES) ?? "[]");
  } catch {
    return [];
  }
};
function guardarReciente(clave: string) {
  // La opción "crear" no se recuerda: cambia con cada búsqueda
  if (clave.startsWith("crear:")) return;
  localStorage.setItem(RECIENTES, JSON.stringify([clave, ...leerRecientes().filter((c) => c !== clave)].slice(0, 6)));
}

const VISTAS: { id: Vista; nombre: string; Icono: LucideIcon; atajo?: IdAtajo }[] = [
  { id: "hoy", nombre: "Hoy", Icono: Sun, atajo: "ir-hoy" },
  { id: "proximas", nombre: "Próximas", Icono: CalendarDays, atajo: "ir-proximas" },
  { id: "asignadas", nombre: "Asignadas a mí", Icono: UserCheck },
  { id: "bandeja", nombre: "Sin lista", Icono: Inbox },
  { id: "compartidas", nombre: "Compartidas", Icono: Share2, atajo: "ir-compartidas" },
  { id: "todas", nombre: "Todas las pendientes", Icono: ListChecks, atajo: "ir-todas" },
  { id: "estadisticas", nombre: "Estadísticas", Icono: BarChart3 },
];

const teclasDe = (id: IdAtajo) => ATAJOS.find((a) => a.id === id)?.teclas;

/** Abre la hoja "Nueva tarea" de la lista visible (si la vista actual no tiene lista, va a Hoy). */
function abrirNuevaTarea(ruta: Ruta, grupos: Grupo[]) {
  const g = ruta.grupo ? grupos.find((x) => x.id === ruta.grupo) : undefined;
  if (g && esGrupoDeListas(g)) navegar({ vista: "hoy" });
  else if (ruta.tarea) navegar({ tarea: null });
  // Después de navegar, para que la hoja tome la lista de la ruta nueva
  setTimeout(() => window.dispatchEvent(new CustomEvent(EVENTO_NUEVA_TAREA)), 0);
}

const temaOscuro = () => document.documentElement.classList.contains("dark");

/** Monta la paleta, el panel de ayuda y los atajos globales. Va una sola vez en la app. */
export function ComandosGlobales({
  onAjustes,
  onNotificaciones,
}: {
  onAjustes: () => void;
  onNotificaciones: () => void;
}) {
  const [paleta, setPaleta] = useState(false);
  const [ayuda, setAyuda] = useState(false);
  const ruta = useRuta();
  const { data: grupos = [] } = useGrupos();
  const refs = useRef({ ruta, grupos, paleta, ayuda });
  useEffect(() => {
    refs.current = { ruta, grupos, paleta, ayuda };
  });

  useEffect(() => {
    const abrir = () => setPaleta(true);
    window.addEventListener(EVENTO_ABRIR_PALETA, abrir);
    let previa: { tecla: string; t: number } | null = null;
    const ejecutar = (id: IdAtajo) => {
      const { ruta, grupos } = refs.current;
      if (id === "paleta" || id === "buscar") setPaleta((v) => (id === "paleta" ? !v : true));
      else if (id === "ayuda") setAyuda(true);
      else if (id === "nueva") abrirNuevaTarea(ruta, grupos);
      else if (id === "ir-hoy") navegar({ vista: "hoy" });
      else if (id === "ir-proximas") navegar({ vista: "proximas" });
      else if (id === "ir-todas") navegar({ vista: "todas" });
      else if (id === "ir-compartidas") navegar({ vista: "compartidas" });
      else if (id === "cerrar") {
        // Los diálogos se cierran solos con Esc; aquí solo el chat o la tarea abierta
        if (ruta.chat) navegar({ chat: false });
        // Solo si nada tiene el foco: un menú o calendario abierto dentro de la tarea se cierra primero
        else if (ruta.tarea && document.activeElement === document.body) navegar({ tarea: null });
      }
    };
    const f = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const tecla = teclaDeEvento(e);
      if (!tecla) return;
      const enCampo = escribiendo(e);
      const hayDialogo = Boolean(document.querySelector('[aria-modal="true"]'));
      const { paleta, ayuda } = refs.current;
      if (tecla === "mod+k") {
        e.preventDefault();
        if (!ayuda) ejecutar("paleta");
        return;
      }
      // Con un diálogo abierto (o escribiendo) las teclas sueltas son para él
      if (enCampo || hayDialogo || paleta || ayuda) return;
      const ahora = Date.now();
      const sec = previa && ahora - previa.t < 1200 ? [previa.tecla, tecla] : null;
      const atajo =
        (sec && ATAJOS.find((a) => a.teclas.length === 2 && a.teclas[0] === sec[0] && a.teclas[1] === sec[1])) ||
        ATAJOS.find((a) => a.teclas.length === 1 && a.teclas[0] === tecla);
      previa = ATAJOS.some((a) => a.teclas.length === 2 && a.teclas[0] === tecla) ? { tecla, t: ahora } : null;
      if (!atajo) return;
      // "g" sola no hace nada: espera la segunda tecla
      if (atajo.teclas.length === 1 && previa) return;
      e.preventDefault();
      previa = null;
      ejecutar(atajo.id);
    };
    window.addEventListener("keydown", f);
    return () => {
      window.removeEventListener(EVENTO_ABRIR_PALETA, abrir);
      window.removeEventListener("keydown", f);
    };
  }, []);

  return (
    <>
      {paleta && (
        <PaletaComandos
          onCerrar={() => setPaleta(false)}
          onAjustes={onAjustes}
          onNotificaciones={onNotificaciones}
          onAyuda={() => setAyuda(true)}
        />
      )}
      {ayuda && <AyudaAtajos onCerrar={() => setAyuda(false)} />}
    </>
  );
}

function PaletaComandos({
  onCerrar,
  onAjustes,
  onNotificaciones,
  onAyuda,
}: {
  onCerrar: () => void;
  onAjustes: () => void;
  onNotificaciones: () => void;
  onAyuda: () => void;
}) {
  const qc = useQueryClient();
  const accion = useAccion();
  const ruta = useRuta();
  const { data: grupos = [] } = useGrupos();
  const [consulta, setConsulta] = useState("");
  const [indice, setIndice] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [recientes] = useState(leerRecientes);
  const listaRef = useRef<HTMLDivElement>(null);

  // Todas las tareas que hay en la caché (listas y detalles), sin repetir
  const tareas = useMemo(() => {
    const porId = new Map<string, TareaCache>();
    for (const [, l] of qc.getQueriesData<TareaCache[]>({ queryKey: ["tareas"] }))
      if (Array.isArray(l)) for (const t of l) if (t?.id) porId.set(t.id, t);
    for (const [, t] of qc.getQueriesData<TareaCache>({ queryKey: ["tarea"] }))
      if (t?.id && !porId.has(t.id)) porId.set(t.id, t);
    return [...porId.values()];
  }, [qc]);

  const nombreGrupo = useCallback(
    (id: string | null) => {
      const g = grupos.find((x) => x.id === id);
      if (!g) return "Sin lista";
      const padre = g.tipo === "seccion" ? grupos.find((x) => x.id === g.padre_id) : undefined;
      return padre ? `${padre.nombre} › ${g.nombre}` : g.nombre;
    },
    [grupos],
  );

  const cerrarY = useCallback(
    (f: () => void) => () => {
      onCerrar();
      f();
    },
    [onCerrar],
  );

  const tareaAbierta = ruta.tarea ? qc.getQueryData<TareaCache>(["tarea", ruta.tarea]) : undefined;

  const comandos: Item[] = useMemo(() => {
    const oscuro = temaOscuro();
    // Con "Oscuro de noche" activo el cambio no se vería y pisaría el tema guardado: no se ofrece
    const noche = esDeNoche(leerApariencia());
    return [
      {
        clave: "cmd:nueva",
        titulo: "Nueva tarea",
        Icono: Plus,
        atajo: teclasDe("nueva"),
        ejecutar: cerrarY(() => abrirNuevaTarea(ruta, grupos)),
      },
      ...VISTAS.map((v) => ({
        clave: `vista:${v.id}`,
        titulo: `Ir a ${v.nombre}`,
        Icono: v.Icono,
        atajo: v.atajo ? teclasDe(v.atajo) : undefined,
        ejecutar: cerrarY(() => navegar({ vista: v.id })),
      })),
      ...(tareaAbierta && !tareaAbierta.completada
        ? [
            {
              clave: "cmd:enfoque",
              titulo: "Iniciar enfoque en esta tarea",
              subtitulo: tareaAbierta.titulo,
              Icono: Timer,
              ejecutar: cerrarY(() => abrirEnfoque(tareaAbierta.id, tareaAbierta.titulo)),
            },
          ]
        : []),
      {
        clave: "cmd:chat",
        titulo: "Abrir el asistente",
        subtitulo: "Necesita conexión",
        Icono: Sparkles,
        ejecutar: cerrarY(() => navegar({ chat: true })),
      },
      { clave: "cmd:notificaciones", titulo: "Ver notificaciones", Icono: Bell, ejecutar: cerrarY(onNotificaciones) },
      { clave: "cmd:ajustes", titulo: "Abrir ajustes", Icono: Settings, ejecutar: cerrarY(onAjustes) },
      ...(noche
        ? []
        : [
            {
              clave: "cmd:tema",
              titulo: oscuro ? "Cambiar a tema claro" : "Cambiar a tema oscuro",
              Icono: oscuro ? Sun : Moon,
              ejecutar: cerrarY(() => aplicarTema(temaOscuro() ? "claro" : "oscuro")),
            },
          ]),
      {
        clave: "cmd:atajos",
        titulo: "Ver atajos de teclado",
        Icono: Keyboard,
        atajo: teclasDe("ayuda"),
        ejecutar: cerrarY(onAyuda),
      },
    ];
  }, [ruta, grupos, cerrarY, onAjustes, onNotificaciones, onAyuda, tareaAbierta]);

  const itemTarea = useCallback(
    (t: TareaCache, tramos?: Tramo[]): Item => ({
      clave: `tarea:${t.id}`,
      titulo: t.titulo,
      subtitulo: nombreGrupo(t.grupo_id) + (t.fecha_limite ? ` · ${fechaCorta(t.fecha_limite)}` : ""),
      Icono: t.completada ? CircleCheck : Circle,
      color: t.color !== "ninguno" ? COLOR[t.color]?.css : undefined,
      tachada: t.completada,
      tramos,
      ejecutar: cerrarY(() => navegar({ tarea: t.id })),
    }),
    [nombreGrupo, cerrarY],
  );

  const itemGrupo = useCallback(
    (g: Grupo, tramos?: Tramo[]): Item => ({
      clave: `grupo:${g.id}`,
      titulo: `${g.icono ? g.icono + " " : ""}${g.nombre}`,
      subtitulo: NOMBRE_TIPO[g.tipo] + (g.archivado ? " archivada" : ""),
      Icono: esGrupoDeListas(g) ? Folder : List,
      color: g.color !== "ninguno" ? COLOR[g.color]?.css : undefined,
      // El icono del grupo (texto del usuario) va delante del nombre: se corre el resaltado
      tramos: tramos?.map(([a, b]) => [a + (g.icono ? g.icono.length + 1 : 0), b + (g.icono ? g.icono.length + 1 : 0)]),
      ejecutar: cerrarY(() => navegar({ grupo: g.id })),
    }),
    [cerrarY],
  );

  // Crear la tarea escrita, con fecha en lenguaje natural ("Llamar a Ana mañana a las 5")
  const crearDirecto = useCallback(
    async (texto: string) => {
      const d = analizarTexto(texto);
      const titulo = d.titulo || texto.trim();
      const g = ruta.grupo ? grupos.find((x) => x.id === ruta.grupo) : undefined;
      const fecha = d.fecha ?? (ruta.vista === "hoy" ? analizarTexto("hoy").fecha : null);
      try {
        const id = nuevoId();
        await accion("crear_tarea", {
          id,
          titulo,
          ...(g && !esGrupoDeListas(g) ? { grupo_id: g.id } : {}),
          ...(fecha ? { fecha_limite: aIsoLocal(fecha, d.hora) } : {}),
          ...(d.repetir ? { repetir: d.repetir, repetir_cada: d.repetirCada } : {}),
        });
        qc.invalidateQueries({ queryKey: ["tareas"] });
        onCerrar();
        navegar({ tarea: id });
      } catch (err) {
        setError((err as Error).message);
      }
    },
    [accion, qc, grupos, ruta, onCerrar],
  );

  const secciones = useMemo(() => {
    const q = consulta.trim();
    const r: { titulo: string; items: Item[] }[] = [];
    if (!q) {
      const rec = recientes
        .map((c) => {
          const [tipo, id] = [c.slice(0, c.indexOf(":")), c.slice(c.indexOf(":") + 1)];
          if (tipo === "tarea") {
            const t = tareas.find((x) => x.id === id);
            return t ? itemTarea(t) : null;
          }
          if (tipo === "grupo") {
            const g = grupos.find((x) => x.id === id);
            return g ? itemGrupo(g) : null;
          }
          return comandos.find((x) => x.clave === c) ?? null;
        })
        .filter((x): x is Item => Boolean(x));
      if (rec.length) r.push({ titulo: "Recientes", items: rec });
      r.push({ titulo: "Comandos", items: comandos.filter((c) => !rec.some((x) => x.clave === c.clave)) });
      return r;
    }
    const ts = tareas
      .map((t) => ({ t, c: coincidir(t.titulo, q) }))
      .filter((x) => x.c)
      // Las pendientes primero
      .sort((a, b) => b.c!.puntaje - (b.t.completada ? 2 : 0) - (a.c!.puntaje - (a.t.completada ? 2 : 0)))
      .slice(0, 8)
      .map((x) => itemTarea(x.t, x.c!.tramos));
    const gs = grupos
      .filter((g) => g.tipo !== "seccion")
      .map((g) => ({ g, c: coincidir(g.nombre, q) }))
      .filter((x) => x.c)
      .sort((a, b) => b.c!.puntaje - (b.g.archivado ? 2 : 0) - (a.c!.puntaje - (a.g.archivado ? 2 : 0)))
      .slice(0, 5)
      .map((x) => itemGrupo(x.g, x.c!.tramos));
    const cs = comandos
      .map((c) => ({ c, m: coincidir(c.titulo, q) }))
      .filter((x) => x.m)
      .sort((a, b) => b.m!.puntaje - a.m!.puntaje)
      .map((x) => ({ ...x.c, tramos: x.m!.tramos }));
    if (ts.length) r.push({ titulo: "Tareas", items: ts });
    if (gs.length) r.push({ titulo: "Listas y grupos", items: gs });
    if (cs.length) r.push({ titulo: "Comandos", items: cs });
    const d = analizarTexto(q);
    const detalle = [describirDeteccion(d), textoRepeticion(d.repetir, d.repetirCada)].filter(Boolean).join(" · ");
    r.push({
      titulo: "Crear",
      items: [
        {
          clave: `crear:${q}`,
          titulo: `Crear tarea “${d.titulo || q}”`,
          subtitulo: detalle || "Funciona sin conexión",
          Icono: Plus,
          ejecutar: () => void crearDirecto(q),
        },
      ],
    });
    return r;
  }, [consulta, tareas, grupos, comandos, recientes, itemTarea, itemGrupo, crearDirecto]);

  const planos = secciones.flatMap((s) => s.items);
  const actual = Math.min(indice, Math.max(0, planos.length - 1));
  const hayResultados = secciones.some((s) => s.titulo !== "Crear");

  // Esc con el foco en cualquier parte de la paleta
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onCerrar]);

  useEffect(() => {
    listaRef.current
      ?.querySelector<HTMLElement>(`[data-indice="${actual}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [actual]);

  function elegir(it: Item) {
    guardarReciente(it.clave);
    it.ejecutar();
  }

  function tecla(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndice((actual + 1) % planos.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndice((actual - 1 + planos.length) % planos.length);
    } else if (e.key === "Home" && planos.length) {
      e.preventDefault();
      setIndice(0);
    } else if (e.key === "End" && planos.length) {
      e.preventDefault();
      setIndice(planos.length - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (planos[actual]) elegir(planos[actual]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCerrar();
    }
  }

  let n = -1;
  return (
    <div
      className="animar-aparecer fixed inset-0 z-[60] flex justify-center bg-[var(--scrim)] sm:items-start sm:px-4 sm:pt-[12vh]"
      onClick={onCerrar}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Paleta de comandos"
        className="animar-subir flex h-full w-full flex-col overflow-hidden bg-sheet sm:h-auto sm:max-h-[min(560px,76dvh)] sm:max-w-xl sm:rounded-[20px] sm:border sm:border-line-2"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-line pr-1.5 pl-4">
          <Search size={20} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden />
          <input
            autoFocus
            className="h-14 min-w-0 flex-1 bg-transparent text-[17px] text-text caret-[var(--accent)] outline-none placeholder:text-muted"
            placeholder="Busca tareas, listas o comandos…"
            value={consulta}
            onChange={(e) => {
              setConsulta(e.target.value);
              setIndice(0);
              setError(null);
            }}
            onKeyDown={tecla}
            role="combobox"
            aria-expanded="true"
            aria-controls="paleta-resultados"
            aria-activedescendant={planos[actual] ? `paleta-op-${actual}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
          />
          {consulta && (
            <button
              type="button"
              className="boton-icono"
              aria-label="Borrar búsqueda"
              onClick={() => {
                setConsulta("");
                setIndice(0);
              }}
            >
              <X size={18} strokeWidth={1.8} />
            </button>
          )}
          <button
            type="button"
            className="h-11 shrink-0 rounded-xl px-3 text-[15px] font-medium text-accent-text transition-colors duration-150 hover:bg-surface-2 sm:hidden"
            onClick={onCerrar}
          >
            Cerrar
          </button>
        </div>

        <div
          ref={listaRef}
          id="paleta-resultados"
          role="listbox"
          aria-label="Resultados"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5"
          style={{ paddingBottom: "max(8px, env(safe-area-inset-bottom))" }}
        >
          {consulta.trim() && !hayResultados && (
            <div className="flex flex-col items-center gap-2 px-6 pt-8 pb-5 text-center">
              <SearchX size={24} strokeWidth={1.8} className="text-muted" aria-hidden />
              <p className="text-[15px] font-medium text-text">Nada coincide con “{consulta.trim()}”</p>
              <p className="max-w-xs text-[13px] text-text-2">
                Se busca en las tareas guardadas en este equipo, también sin conexión. Puedes crearla
                ahora; entiende fechas como “mañana a las 5” o “cada lunes”.
              </p>
            </div>
          )}
          {secciones.map((s) => (
            <div key={s.titulo} role="group" aria-label={s.titulo} className="mb-1">
              <div className="etiqueta-seccion px-3 pt-2.5 pb-1.5">{s.titulo}</div>
              {s.items.map((it) => {
                n++;
                const i = n;
                const activo = i === actual;
                return (
                  <div
                    key={it.clave}
                    id={`paleta-op-${i}`}
                    data-indice={i}
                    role="option"
                    aria-selected={activo}
                    onMouseMove={() => indice !== i && setIndice(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => elegir(it)}
                    className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-[10px] px-3 py-1.5 transition-colors duration-150 ${
                      activo ? "bg-surface-2" : ""
                    }`}
                  >
                    <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line text-text-2">
                      <it.Icono size={16} strokeWidth={1.8} aria-hidden />
                      {it.color && (
                        <span
                          className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-[3px] shadow-[0_0_0_2px_var(--sheet)]"
                          style={{ background: it.color }}
                          aria-hidden
                        />
                      )}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span
                        className={`truncate text-[15px] ${it.tachada ? "text-muted line-through" : "text-text"}`}
                      >
                        <Resaltado texto={it.titulo} tramos={it.tramos} />
                      </span>
                      {it.subtitulo && <span className="truncate text-xs text-muted">{it.subtitulo}</span>}
                    </span>
                    {it.atajo && (
                      <span className="hidden shrink-0 gap-1 sm:flex" aria-hidden>
                        {it.atajo.map((t) => (
                          <kbd key={t} className={TECLA}>
                            {nombreTecla(t)}
                          </kbd>
                        ))}
                      </span>
                    )}
                    {activo && (
                      <CornerDownLeft size={16} strokeWidth={1.8} className="hidden shrink-0 text-muted sm:block" aria-hidden />
                    )}
                  </div>
                );
              })}
            </div>
          ))}
          {error && <p className="px-3 py-2 text-sm text-danger" role="alert">{error}</p>}
        </div>

        <div className="hidden items-center gap-4 border-t border-line px-4 py-2.5 text-xs text-muted sm:flex">
          <span className="flex items-center gap-1.5">
            <kbd className={TECLA}>↑</kbd>
            <kbd className={TECLA}>↓</kbd> moverse
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className={TECLA}>Enter</kbd> abrir
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className={TECLA}>Esc</kbd> cerrar
          </span>
        </div>
      </div>
    </div>
  );
}

function Resaltado({ texto, tramos }: { texto: string; tramos?: Tramo[] }) {
  if (!tramos?.length) return <>{texto}</>;
  return (
    <>
      {trozos(texto, tramos).map((p, i) =>
        p.marca ? (
          <mark key={i} className="rounded-[3px] bg-accent-soft px-px text-accent-text">
            {p.t}
          </mark>
        ) : (
          <span key={i}>{p.t}</span>
        ),
      )}
    </>
  );
}

function fechaCorta(iso: string) {
  const d = new Date(iso);
  const dia = d.toLocaleDateString("es", { weekday: "short", day: "numeric", month: "short" }).replace(/,/g, "");
  const finDia = d.getHours() === 23 && d.getMinutes() >= 59;
  return finDia ? dia : `${dia}, ${d.toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" })}`;
}
