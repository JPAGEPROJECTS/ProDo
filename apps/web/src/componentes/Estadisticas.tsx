"use client";
// Vista "Estadísticas": progreso calculado con lib/estadisticas.ts a partir de la caché de
// TanStack Query (funciona sin conexión) más una consulta propia de las completadas recientes.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, CalendarClock, Flame, Target, Timer, TriangleAlert } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useGrupos } from "@/lib/datos";
import { useSesionesEnfoque } from "@/lib/enfoque";
import {
  EVENTO_META,
  enfoquePorDia,
  fechasCompletadas,
  guardarMeta,
  horaPico,
  inicioDia,
  leerMeta,
  porHora,
  porLista,
  racha,
  resumen,
  serieDiaria,
  textoHora,
  unirTareas,
  vencidasPendientes,
  type Dia,
  type MetaDiaria,
  type TareaStats,
} from "@/lib/estadisticas";
import { navegar } from "@/lib/ruta";
import { useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";

const CAMPOS =
  "id, titulo, grupo_id, completada, completada_en, completada_por, fecha_limite, dueno_id, asignado_a, actualizado_en";
const DIAS_HISTORIA = 120;

/** Completadas recientes y vencidas pendientes del servidor (queda en la caché persistida). */
function useTareasServidor(uid: string | undefined) {
  return useQuery({
    queryKey: ["estadisticas", uid],
    enabled: Boolean(uid),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const sb = supabase();
      const desde = new Date(Date.now() - DIAS_HISTORIA * 86_400_000).toISOString();
      const [hechas, vencidas] = await Promise.all([
        sb
          .from("tareas")
          .select(CAMPOS)
          .eq("completada", true)
          .gte("completada_en", desde)
          .order("completada_en", { ascending: false })
          .limit(2000),
        sb
          .from("tareas")
          .select(CAMPOS)
          .eq("completada", false)
          .lt("fecha_limite", new Date().toISOString())
          .limit(500),
      ]);
      if (hechas.error) throw hechas.error;
      if (vencidas.error) throw vencidas.error;
      return { tareas: [...hechas.data, ...vencidas.data] as TareaStats[], en: Date.now() };
    },
  });
}

/** Tareas que ya están en la caché de las listas y del detalle, y cuándo se guardaron. */
function useTareasCache() {
  const qc = useQueryClient();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const quitar = qc.getQueryCache().subscribe(() => {
      clearTimeout(t);
      t = setTimeout(() => setVersion((v) => v + 1), 400);
    });
    return () => {
      clearTimeout(t);
      quitar();
    };
  }, [qc]);
  return useMemo(() => {
    void version;
    const filas: { tarea: TareaStats; en: number }[] = [];
    for (const q of qc.getQueryCache().findAll({ queryKey: ["tareas"] })) {
      const d = q.state.data;
      if (Array.isArray(d)) for (const t of d as TareaStats[]) filas.push({ tarea: t, en: q.state.dataUpdatedAt });
    }
    for (const q of qc.getQueryCache().findAll({ queryKey: ["tarea"] })) {
      const t = q.state.data as TareaStats | undefined;
      if (t && !Array.isArray(t) && t.id) filas.push({ tarea: t, en: q.state.dataUpdatedAt });
    }
    return filas;
  }, [qc, version]);
}

function useMetaTexto(): string {
  return useSyncExternalStore(
    (f) => {
      window.addEventListener(EVENTO_META, f);
      window.addEventListener("storage", f);
      return () => {
        window.removeEventListener(EVENTO_META, f);
        window.removeEventListener("storage", f);
      };
    },
    () => JSON.stringify(leerMeta()),
    () => JSON.stringify({ activa: false, cantidad: 5 }),
  );
}

/** La meta diaria como objeto (useSyncExternalStore necesita un valor estable: se pasa como texto). */
export function useMetaDiaria(): MetaDiaria {
  const texto = useMetaTexto();
  return useMemo(() => JSON.parse(texto) as MetaDiaria, [texto]);
}

/** Todas las tareas conocidas para las estadísticas: servidor + caché (lo más nuevo manda). */
export function useTareasEstadisticas() {
  const { sesion } = useSesion();
  const uid = sesion?.user.id;
  const servidor = useTareasServidor(uid);
  const cache = useTareasCache();
  const tareas = useMemo(() => {
    const enServidor = servidor.data?.en ?? 0;
    const viejas = cache.filter((f) => f.en <= enServidor).map((f) => f.tarea);
    const nuevas = cache.filter((f) => f.en > enServidor).map((f) => f.tarea);
    return unirTareas(viejas, servidor.data?.tareas ?? [], nuevas);
  }, [servidor.data, cache]);
  return {
    uid,
    tareas,
    cargando: servidor.isLoading && cache.length === 0,
    error: servidor.error && !servidor.data ? (servidor.error as Error) : null,
  };
}

// ---------- Vista ----------

export function Estadisticas() {
  const { uid, tareas, cargando, error } = useTareasEstadisticas();
  const sesiones = useSesionesEnfoque();
  const { data: grupos = [] } = useGrupos();
  const [rango, setRango] = useState<14 | 30>(14);
  // Se recalcula al cambiar de día con la vista abierta
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const datos = useMemo(() => {
    const fechas = uid ? fechasCompletadas(tareas, uid) : [];
    const nombres = new Map(grupos.map((g) => [g.id, g.nombre]));
    const hace30 = inicioDia(ahora);
    hace30.setDate(hace30.getDate() - 29);
    const hace90 = inicioDia(ahora);
    hace90.setDate(hace90.getDate() - 89);
    const horas = porHora(fechas.filter((d) => d >= hace90));
    return {
      fechas,
      resumen: resumen(fechas, ahora),
      racha: racha(fechas, ahora),
      diario: serieDiaria(fechas, rango, (d) => d, () => 1, ahora),
      listas: uid ? porLista(tareas, uid, nombres, hace30) : [],
      vencidas: vencidasPendientes(tareas, ahora),
      enfoque: enfoquePorDia(sesiones, 14, ahora),
      horas,
      pico: horaPico(horas),
    };
  }, [uid, tareas, grupos, sesiones, rango, ahora]);

  const minutosSemana = datos.enfoque.slice(-7).reduce((s, d) => s + d.valor, 0);
  const vacio = datos.fechas.length === 0 && sesiones.length === 0 && datos.vencidas.length === 0;

  return (
    <div className="mx-auto max-w-3xl pb-6">
      <div className="px-5 pt-2.5 pb-[18px]">
        <div className="etiqueta-seccion !text-xs">Progreso</div>
        <h1 className="titulo-display mt-1.5 text-[40px] leading-[1.05]">Estadísticas</h1>
      </div>

      {error && (
        <p className="mx-4 mb-3 rounded-xl bg-overdue-soft p-3 text-sm text-overdue" role="status">
          No pude traer el historial del servidor. Muestro lo que hay guardado en el equipo.
        </p>
      )}

      {cargando ? (
        <Esqueleto />
      ) : vacio ? (
        <div className="mx-4 flex flex-col items-center gap-2 rounded-[14px] border border-dashed border-line-2 px-6 py-12 text-center">
          <BarChart3 size={24} strokeWidth={1.8} className="text-muted" />
          <p className="text-[15px] font-medium">Aún no hay nada que medir</p>
          <p className="max-w-xs text-[13px] text-muted">
            Completa tareas o usa el modo enfoque desde una tarea. Aquí verás tu ritmo, tus rachas y a qué
            hora rindes más.
          </p>
          <button className="boton-suave mt-2" onClick={() => navegar({ vista: "hoy" })}>
            Ir a Hoy
          </button>
        </div>
      ) : (
        <div className="grid gap-3 px-4">
          <div className="grid grid-cols-3 gap-2">
            <Cifra etiqueta="Hoy" valor={datos.resumen.hoy} />
            <Cifra etiqueta="Esta semana" valor={datos.resumen.semana} />
            <Cifra etiqueta="Este mes" valor={datos.resumen.mes} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Cifra
              etiqueta="Racha"
              valor={datos.racha.actual}
              unidad={datos.racha.actual === 1 ? "día" : "días"}
              Icono={Flame}
              nota={
                datos.racha.actual > 0 && !datos.racha.hoyCuenta
                  ? "Completa algo hoy para seguirla"
                  : `Mejor: ${datos.racha.mejor} ${datos.racha.mejor === 1 ? "día" : "días"}`
              }
            />
            <Cifra
              etiqueta="Vencidas"
              valor={datos.vencidas.length}
              unidad="pendientes"
              Icono={TriangleAlert}
              aviso={datos.vencidas.length > 0}
              nota={datos.vencidas.length ? "Revísalas en Hoy" : "Nada atrasado"}
              onClick={datos.vencidas.length ? () => navegar({ vista: "hoy" }) : undefined}
            />
          </div>

          <MetaConfig completadasHoy={datos.resumen.hoy} />

          <Panel
            titulo="Completadas por día"
            extra={
              <div className="flex rounded-[10px] bg-surface-2 p-0.5" role="group" aria-label="Rango">
                {([14, 30] as const).map((n) => (
                  <button
                    key={n}
                    aria-pressed={rango === n}
                    className={`min-h-11 sm:min-h-9 rounded-lg px-3 text-xs font-semibold tabular-nums transition duration-150 ${rango === n ? "bg-surface text-text" : "text-muted"}`}
                    onClick={() => setRango(n)}
                  >
                    {n} días
                  </button>
                ))}
              </div>
            }
          >
            <Barras dias={datos.diario} unidad={(v) => `${v} ${v === 1 ? "tarea" : "tareas"}`} />
            <TablaDias dias={datos.diario} encabezado="Completadas" />
          </Panel>

          <Panel
            titulo="Minutos de enfoque"
            extra={<span className="text-xs text-muted tabular-nums">{minutosSemana} min en 7 días</span>}
          >
            {sesiones.length === 0 ? (
              <div className="flex items-center gap-3 py-4 text-sm text-muted">
                <Timer size={20} strokeWidth={1.8} className="shrink-0" />
                Abre una tarea y toca el temporizador para empezar una sesión de enfoque.
              </div>
            ) : (
              <>
                <Barras
                  dias={datos.enfoque}
                  color="var(--c-mint)"
                  unidad={(v) => `${v} min`}
                />
                <TablaDias dias={datos.enfoque} encabezado="Minutos" />
              </>
            )}
          </Panel>

          <div className="grid gap-3 sm:grid-cols-2">
            <Panel titulo="Por lista · 30 días">
              {datos.listas.length === 0 ? (
                <p className="py-4 text-sm text-muted">Sin tareas completadas en los últimos 30 días.</p>
              ) : (
                <PorListas filas={datos.listas} />
              )}
            </Panel>
            <Panel titulo="Hora del día · 90 días">
              {datos.pico === null ? (
                <p className="py-4 text-sm text-muted">Todavía no hay suficientes datos.</p>
              ) : (
                <>
                  <p className="mb-3 flex items-center gap-2 text-sm text-text-2">
                    <CalendarClock size={16} strokeWidth={1.8} className="shrink-0 text-muted" />
                    Rindes más hacia las <b className="font-semibold text-text">{textoHora(datos.pico)}</b>
                  </p>
                  <Horas horas={datos.horas} pico={datos.pico} />
                </>
              )}
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}

function Esqueleto() {
  return (
    <div className="grid gap-3 px-4" aria-label="Cargando estadísticas">
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[84px] animate-pulse rounded-[14px] bg-surface-2" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[0, 1].map((i) => (
          <div key={i} className="h-[96px] animate-pulse rounded-[14px] bg-surface-2" />
        ))}
      </div>
      <div className="h-[220px] animate-pulse rounded-[14px] bg-surface-2" />
    </div>
  );
}

function Cifra({
  etiqueta,
  valor,
  unidad,
  nota,
  Icono,
  aviso,
  onClick,
}: {
  etiqueta: string;
  valor: number;
  unidad?: string;
  nota?: string;
  Icono?: typeof Flame;
  aviso?: boolean;
  onClick?: () => void;
}) {
  const contenido = (
    <>
      <span className="etiqueta-seccion flex items-center gap-1.5">
        {Icono && <Icono size={14} strokeWidth={2} className={aviso ? "text-overdue" : ""} />}
        {etiqueta}
      </span>
      <span className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5">
        <span
          className={`text-[30px] leading-none font-semibold tracking-[-0.03em] tabular-nums ${aviso ? "text-overdue" : ""}`}
        >
          {valor}
        </span>
        {unidad && <span className="text-xs text-muted">{unidad}</span>}
      </span>
      {nota && <span className="mt-1.5 block text-xs text-muted min-[401px]:truncate">{nota}</span>}
    </>
  );
  const clase = "tarjeta flex min-w-0 flex-col p-3.5 text-left max-[400px]:p-2.5 [overflow-wrap:anywhere]";
  return onClick ? (
    <button className={`${clase} transition duration-150 hover:bg-surface-2`} onClick={onClick}>
      {contenido}
    </button>
  ) : (
    <div className={clase}>{contenido}</div>
  );
}

function Panel({
  titulo,
  extra,
  children,
}: {
  titulo: string;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="tarjeta min-w-0 p-4" aria-label={titulo}>
      <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-2">
        <h2 className="etiqueta-seccion">{titulo}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

function useAncho<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [ancho, setAncho] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setAncho(el.clientWidth);
    const ro = new ResizeObserver(() => setAncho(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, ancho] as const;
}

const fechaCorta = (d: Date) => d.toLocaleDateString("es", { day: "numeric", month: "short" });
const fechaLarga = (d: Date) => d.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" });

/** Barras verticales en SVG, una por día, con tooltip al pasar o tocar. */
function Barras({
  dias,
  color = "var(--accent-text)",
  unidad,
}: {
  dias: Dia[];
  color?: string;
  unidad: (v: number) => string;
}) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const [activo, setActivo] = useState<number | null>(null);
  const alto = 140;
  const abajo = 22; // espacio para las fechas
  const arriba = 14;
  const max = Math.max(1, ...dias.map((d) => d.valor));
  const n = dias.length;
  const paso = ancho / Math.max(1, n);
  const gap = 2;
  const barra = Math.max(2, Math.min(22, paso - gap * 2));
  const h = alto - abajo - arriba;
  const y = (v: number) => arriba + h - (v / max) * h;
  const etiquetas = new Set([0, Math.floor((n - 1) / 2), n - 1]);
  const d = activo !== null ? dias[activo] : null;

  return (
    <div ref={ref} className="relative w-full select-none">
      {ancho > 0 && (
        <svg
          width={ancho}
          height={alto}
          role="img"
          aria-label={`Gráfico de barras de los últimos ${n} días. Máximo ${unidad(max)}.`}
          onPointerLeave={() => setActivo(null)}
        >
          {/* Línea de referencia del máximo */}
          <line x1={0} x2={ancho} y1={y(max)} y2={y(max)} stroke="var(--line)" strokeDasharray="2 3" />
          <text x={ancho} y={y(max) - 4} textAnchor="end" className="fill-[var(--muted)] text-[10px] tabular-nums">
            {max}
          </text>
          <line x1={0} x2={ancho} y1={arriba + h} y2={arriba + h} stroke="var(--line-2)" />
          {dias.map((dia, i) => {
            const cx = paso * i + paso / 2;
            const alturaBarra = dia.valor ? Math.max(3, arriba + h - y(dia.valor)) : 0;
            const r = Math.min(4, barra / 2, alturaBarra);
            const x0 = cx - barra / 2;
            const y0 = arriba + h - alturaBarra;
            return (
              <g key={dia.clave}>
                {alturaBarra > 0 && (
                  <path
                    d={`M${x0},${arriba + h} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + barra - r} Q${x0 + barra},${y0} ${x0 + barra},${y0 + r} V${arriba + h} Z`}
                    fill={color}
                    opacity={activo === null || activo === i ? 1 : 0.45}
                    className="transition-opacity duration-150"
                  />
                )}
                {etiquetas.has(i) && (
                  <text
                    x={i === 0 ? Math.max(0, x0) : i === n - 1 ? Math.min(ancho, x0 + barra) : cx}
                    y={alto - 6}
                    textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
                    className="fill-[var(--muted)] text-[10px]"
                  >
                    {i === n - 1 ? "Hoy" : fechaCorta(dia.fecha)}
                  </text>
                )}
                {/* Zona táctil más grande que la barra */}
                <rect
                  x={paso * i}
                  y={0}
                  width={paso}
                  height={alto - abajo}
                  fill="transparent"
                  onPointerEnter={() => setActivo(i)}
                  onPointerDown={() => setActivo(i)}
                />
              </g>
            );
          })}
        </svg>
      )}
      {d && activo !== null && (
        <div
          className="pointer-events-none absolute top-0 z-10 rounded-lg border border-line-2 bg-sheet px-2.5 py-1.5 text-xs whitespace-nowrap"
          style={{
            left: Math.min(Math.max(0, paso * activo + paso / 2 - 70), Math.max(0, ancho - 140)),
          }}
          role="status"
        >
          <div className="font-semibold text-text tabular-nums">{unidad(d.valor)}</div>
          <div className="text-muted first-letter:uppercase">{fechaLarga(d.fecha)}</div>
        </div>
      )}
    </div>
  );
}

function TablaDias({ dias, encabezado }: { dias: Dia[]; encabezado: string }) {
  return (
    <details className="mt-2 text-sm">
      <summary className="inline-flex min-h-11 sm:min-h-9 cursor-pointer items-center text-xs font-medium text-muted">
        Ver como tabla
      </summary>
      <table className="mt-1 w-full text-left tabular-nums">
        <thead>
          <tr className="text-xs text-muted">
            <th className="py-1 font-medium">Día</th>
            <th className="py-1 text-right font-medium">{encabezado}</th>
          </tr>
        </thead>
        <tbody>
          {[...dias].reverse().map((d) => (
            <tr key={d.clave} className="border-t border-line">
              <td className="py-1 first-letter:uppercase">{fechaLarga(d.fecha)}</td>
              <td className="py-1 text-right">{d.valor}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function PorListas({ filas }: { filas: { id: string | null; nombre: string; valor: number }[] }) {
  const max = Math.max(1, ...filas.map((f) => f.valor));
  const total = filas.reduce((s, f) => s + f.valor, 0);
  return (
    <ul className="grid gap-2.5">
      {filas.map((f) => (
        <li key={f.id ?? "sin"}>
          <button
            className="block w-full text-left disabled:cursor-default"
            disabled={!f.id || f.id === "__otras"}
            onClick={() => f.id && navegar({ grupo: f.id })}
            aria-label={`${f.nombre}: ${f.valor} completadas, ${Math.round((f.valor / total) * 100)} %`}
          >
            <span className="flex items-baseline justify-between gap-2 text-[13px]">
              <span className="truncate text-text-2">{f.nombre}</span>
              <span className="shrink-0 font-semibold tabular-nums">{f.valor}</span>
            </span>
            <svg className="mt-1 block h-2 w-full" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden>
              <rect x="0" y="0" width="100" height="8" rx="0" fill="var(--surface-2)" />
              <rect x="0" y="0" width={(f.valor / max) * 100} height="8" fill="var(--accent-text)" />
            </svg>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Horas({ horas, pico }: { horas: number[]; pico: number }) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const [activo, setActivo] = useState<number | null>(null);
  const alto = 84;
  const abajo = 18;
  const max = Math.max(1, ...horas);
  const paso = ancho / 24;
  const barra = Math.max(2, paso - 2);
  const h = alto - abajo;
  const ver = activo ?? pico;
  return (
    <div ref={ref} className="w-full select-none">
      {ancho > 0 && (
        <svg
          width={ancho}
          height={alto}
          role="img"
          aria-label={`Completadas por hora del día. La hora con más es las ${textoHora(pico)}.`}
          onPointerLeave={() => setActivo(null)}
        >
          <line x1={0} x2={ancho} y1={h} y2={h} stroke="var(--line-2)" />
          {horas.map((v, i) => {
            const ah = v ? Math.max(2, (v / max) * (h - 4)) : 0;
            return (
              <g key={i}>
                {ah > 0 && (
                  <rect
                    x={paso * i + 1}
                    y={h - ah}
                    width={barra}
                    height={ah}
                    rx={Math.min(2, barra / 2)}
                    fill={i === ver ? "var(--accent-text)" : "var(--line-2)"}
                  />
                )}
                {i % 6 === 0 && (
                  <text x={paso * i + 1} y={alto - 4} className="fill-[var(--muted)] text-[10px] tabular-nums">
                    {i}h
                  </text>
                )}
                <rect
                  x={paso * i}
                  y={0}
                  width={paso}
                  height={h}
                  fill="transparent"
                  onPointerEnter={() => setActivo(i)}
                  onPointerDown={() => setActivo(i)}
                />
              </g>
            );
          })}
        </svg>
      )}
      <p className="mt-1 text-xs text-muted tabular-nums" role="status">
        {textoHora(ver)}: {horas[ver]} {horas[ver] === 1 ? "completada" : "completadas"}
      </p>
    </div>
  );
}

function MetaConfig({ completadasHoy }: { completadasHoy: number }) {
  const meta = useMetaDiaria();
  const p = Math.min(1, completadasHoy / meta.cantidad);
  return (
    <section className="tarjeta p-4" aria-label="Meta diaria">
      <div className="flex items-center gap-3">
        <Target size={18} strokeWidth={1.8} className="shrink-0 text-muted" />
        <div className="min-w-0 flex-1">
          <div className="etiqueta-seccion">Meta diaria</div>
          <div className="mt-0.5 text-sm text-text-2">
            {meta.activa ? (
              <>
                <b className="font-semibold text-text tabular-nums">
                  {completadasHoy} de {meta.cantidad}
                </b>{" "}
                tareas hoy{completadasHoy >= meta.cantidad ? ". Meta cumplida." : ""}
              </>
            ) : (
              "Ponte un número de tareas al día y míralo en Hoy."
            )}
          </div>
        </div>
        <button
          role="switch"
          aria-checked={meta.activa}
          aria-label="Activar meta diaria"
          className="grid h-11 w-12 shrink-0 place-items-center"
          onClick={() => guardarMeta({ ...meta, activa: !meta.activa })}
        >
          <span
            className={`relative h-6 w-10 rounded-full transition-colors duration-150 ${meta.activa ? "bg-accent" : "bg-surface-3"}`}
            aria-hidden
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow-sm transition-transform duration-150 ${meta.activa ? "translate-x-[18px]" : "translate-x-0.5"}`}
            />
          </span>
        </button>
      </div>
      {meta.activa && (
        <div className="mt-3 flex items-center gap-3">
          <div
            className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-label="Progreso de la meta"
            aria-valuemin={0}
            aria-valuemax={meta.cantidad}
            aria-valuenow={completadasHoy}
          >
            <div className="h-full rounded-full bg-accent-text transition-[width] duration-200" style={{ width: `${p * 100}%` }} />
          </div>
          <label className="flex items-center gap-1.5 text-xs text-muted">
            Meta
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={50}
              className="campo !w-16 !px-2 !py-1.5 text-center tabular-nums"
              value={meta.cantidad}
              onChange={(e) =>
                guardarMeta({ ...meta, cantidad: Math.min(50, Math.max(1, Number(e.target.value) || 1)) })
              }
            />
          </label>
        </div>
      )}
    </section>
  );
}
