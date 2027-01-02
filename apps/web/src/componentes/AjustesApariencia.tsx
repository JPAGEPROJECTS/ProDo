"use client";
// Ajustes → Apariencia: tema (con miniaturas reales), color de acento, texto, densidad, tipografía y movimiento.
// Todo se guarda en el equipo (localStorage) y se ve al instante en la vista previa y en la app.
import { Check, Monitor, MoonStar, Rows3, Rows4, Sparkles } from "lucide-react";
import { esHora, hora12 } from "@prodo/core";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ACENTOS, aplicarAcento, leerAcento, type Acento } from "@/lib/acento";
import {
  DENSIDADES,
  FUENTES,
  TAMANOS_TEXTO,
  EVENTO_APARIENCIA,
  TEMAS,
  esDeNoche,
  leerApariencia,
  temaEfectivo,
  type Apariencia,
  type IdTema,
} from "@/lib/apariencia";
import { aplicarApariencia } from "@/lib/tema";
import { Interruptor } from "./ui";

type Opcion = { id: string };

/**
 * Grupo de radios accesible: Tab entra al seleccionado, las flechas mueven y eligen (como un
 * radiogroup nativo), Inicio/Fin van a los extremos.
 */
function GrupoRadio<T extends Opcion>({
  etiqueta,
  opciones,
  valor,
  onCambio,
  className,
  render,
}: {
  etiqueta: string;
  opciones: readonly T[];
  valor: string;
  onCambio: (id: T["id"]) => void;
  className: string;
  render: (o: T, elegido: boolean) => { contenido: ReactNode; className: string; titulo?: string };
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const actual = Math.max(
    0,
    opciones.findIndex((o) => o.id === valor),
  );

  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    const n = opciones.length;
    const mapa: Record<string, number> = {
      ArrowRight: actual + 1,
      ArrowDown: actual + 1,
      ArrowLeft: actual - 1,
      ArrowUp: actual - 1,
      Home: 0,
      End: n - 1,
    };
    if (!(e.key in mapa)) return;
    e.preventDefault();
    const i = (mapa[e.key] + n) % n;
    onCambio(opciones[i].id);
    refs.current[i]?.focus();
  }

  return (
    <div role="radiogroup" aria-label={etiqueta} className={className} onKeyDown={teclas}>
      {opciones.map((o, i) => {
        const elegido = o.id === valor;
        const r = render(o, elegido);
        return (
          <button
            key={o.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={elegido}
            tabIndex={i === actual ? 0 : -1}
            title={r.titulo}
            onClick={() => onCambio(o.id)}
            className={r.className}
          >
            {r.contenido}
          </button>
        );
      })}
    </div>
  );
}

/** Miniatura con los tokens reales del tema: el contenedor lleva data-tema (y .dark si es oscuro). */
function Miniatura({ tema, acento }: { tema: IdTema; acento: Acento }) {
  const oscuro = TEMAS.find((t) => t.id === tema)?.oscuro;
  return (
    <span
      data-tema={tema}
      data-acento={acento === "lima" ? undefined : acento}
      className={`${oscuro ? "dark" : ""} block w-full overflow-hidden rounded-[10px] border border-line bg-bg p-1.5`}
      aria-hidden
    >
      <span className="flex items-center justify-between gap-1 px-0.5 pb-1.5">
        <span className="h-1.5 w-8 rounded-full bg-text" />
        <span className="h-3 w-3 rounded-[4px] bg-accent" />
      </span>
      <span className="flex flex-col gap-1">
        {[0, 1].map((i) => (
          <span
            key={i}
            className="flex items-center gap-1.5 rounded-[6px] border border-line bg-surface px-1.5 py-1.5"
          >
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-[3px] border-[1.5px] ${
                i === 1 ? "border-accent bg-accent" : "border-[var(--casilla-borde)]"
              }`}
            />
            <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
              <span className={`h-1 rounded-full bg-text ${i === 0 ? "w-4/5" : "w-3/5"}`} />
              <span className="h-1 w-2/5 rounded-full bg-muted" />
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}

function Bloque({ titulo, detalle, children }: { titulo: string; detalle?: string; children: ReactNode }) {
  return (
    <div className="border-t border-line px-3.5 pt-3 pb-3.5 first:border-t-0">
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <span className="text-[15px]">{titulo}</span>
        {detalle && <span className="truncate text-sm text-muted">{detalle}</span>}
      </div>
      {children}
    </div>
  );
}

const claseSegmento = (elegido: boolean) =>
  `flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[10px] px-2 text-sm font-medium transition duration-150 ${
    elegido ? "bg-surface text-text shadow-[0_0_0_1px_var(--line-2)]" : "text-text-2 hover:text-text"
  }`;

/** Vista previa: una lista de ejemplo dibujada con los tokens que están activos ahora. */
function VistaPrevia() {
  return (
    <div className="rounded-[14px] border border-line bg-bg p-3" aria-hidden>
      <div className="etiqueta-seccion">Vista previa</div>
      <div className="titulo-display mt-1 text-2xl">Hoy</div>
      <ul className="mt-2.5 flex flex-col gap-2">
        {[
          { titulo: "Revisar el presupuesto del viaje", meta: "Mañana", hecha: false },
          { titulo: "Llamar a la imprenta", meta: "Vencida", hecha: false, aviso: true },
          { titulo: "Enviar el borrador", meta: "", hecha: true },
        ].map((t) => (
          <li key={t.titulo} className="fila-tarea tarjeta flex gap-3 py-[13px] pr-3.5 pl-3">
            <span
              className={`mt-px grid h-[22px] w-[22px] shrink-0 place-items-center rounded-[7px] border-[1.5px] ${
                t.hecha
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-[var(--casilla-borde)] bg-[var(--casilla-fondo)]"
              }`}
            >
              {t.hecha && <Check size={14} strokeWidth={3} />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col items-start">
              <span
                className={`w-full text-[15px] leading-[1.35] font-medium ${
                  t.hecha ? "text-muted line-through decoration-line-2" : ""
                }`}
              >
                {t.titulo}
              </span>
              {t.meta && (
                <span className="mt-[9px] flex gap-1.5">
                  <span className={`chip ${t.aviso ? "!bg-overdue-soft !text-overdue" : ""}`}>{t.meta}</span>
                  {!t.aviso && <span className="chip !bg-accent-soft !text-accent-text">Trabajo</span>}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="boton-primario pointer-events-none !min-h-9 !px-3 !text-sm">Botón principal</span>
        <span className="text-sm text-accent-text">Enlace</span>
        <span className="ml-auto text-xs text-muted tabular-nums">3 tareas</span>
      </div>
    </div>
  );
}

export function AjustesApariencia() {
  const [ap, setAp] = useState<Apariencia>(() => leerApariencia());
  const [acento, setAcento] = useState<Acento>(() => leerAcento());
  const [sistemaReduce, setSistemaReduce] = useState(false);
  const [efectivo, setEfectivo] = useState<IdTema>(() => temaEfectivo(leerApariencia()));

  const [nocheActiva, setNocheActiva] = useState(() => esDeNoche(leerApariencia()));

  useEffect(() => {
    const mqMov = matchMedia("(prefers-reduced-motion: reduce)");
    const mqOsc = matchMedia("(prefers-color-scheme: dark)");
    const f = () => {
      setSistemaReduce(mqMov.matches);
      setEfectivo(temaEfectivo(leerApariencia()));
      setNocheActiva(esDeNoche(leerApariencia()));
    };
    f();
    mqMov.addEventListener("change", f);
    mqOsc.addEventListener("change", f);
    window.addEventListener(EVENTO_APARIENCIA, f);
    return () => {
      mqMov.removeEventListener("change", f);
      mqOsc.removeEventListener("change", f);
      window.removeEventListener(EVENTO_APARIENCIA, f);
    };
  }, []);

  function cambiar(c: Partial<Apariencia>) {
    const nueva = { ...ap, ...c };
    setAp(nueva);
    aplicarApariencia(nueva);
    setEfectivo(temaEfectivo(nueva));
    setNocheActiva(esDeNoche(nueva));
  }

  function cambiarAcento(a: Acento) {
    setAcento(a);
    aplicarAcento(a);
  }

  const opcionesTema = [{ id: "sistema" as const }, ...TEMAS];
  const claros = TEMAS.filter((t) => !t.oscuro);
  const oscuros = TEMAS.filter((t) => t.oscuro);
  const nombreTema = (id: string) => TEMAS.find((t) => t.id === id)?.nombre ?? "";

  const chipTema = (o: Opcion, elegido: boolean) => ({
    className: `flex min-h-11 items-center gap-2 rounded-xl border px-2.5 text-left text-[13px] transition duration-150 ${
      elegido ? "border-accent-text bg-accent-soft text-text" : "border-line-2 text-text-2 hover:bg-surface-2"
    }`,
    contenido: (
      <>
        <span
          data-tema={o.id}
          className={`${TEMAS.find((t) => t.id === o.id)?.oscuro ? "dark" : ""} grid h-6 w-6 shrink-0 place-items-center rounded-full border border-line bg-bg`}
          aria-hidden
        >
          <span className="h-2.5 w-2.5 rounded-full bg-text" />
        </span>
        <span className="min-w-0 flex-1 truncate">{nombreTema(o.id)}</span>
      </>
    ),
  });

  return (
    <section className="mx-4 mb-[18px]">
      <h2 className="etiqueta-seccion mb-2.5 pl-1">Apariencia</h2>
      <div className="overflow-hidden rounded-[20px] border border-line bg-surface">
        <div className="px-3.5 pt-3.5 pb-1">
          <VistaPrevia />
        </div>

        <Bloque
          titulo="Tema"
          detalle={ap.tema === "sistema" ? `Sistema · ${nombreTema(efectivo)}` : nombreTema(ap.tema)}
        >
          <GrupoRadio
            etiqueta="Tema"
            opciones={opcionesTema}
            valor={ap.tema}
            onCambio={(tema) => cambiar({ tema })}
            className="grid grid-cols-3 gap-2"
            render={(o, elegido) => {
              const t = TEMAS.find((x) => x.id === o.id);
              return {
                titulo: t?.descripcion ?? "Claro u oscuro según el equipo",
                className: `group flex flex-col items-stretch gap-1.5 rounded-[14px] border p-1.5 text-left transition duration-150 ${
                  elegido
                    ? "border-accent-text bg-accent-soft"
                    : "border-line hover:border-line-2 hover:bg-surface-2"
                }`,
                contenido: (
                  <>
                    <span className="relative block">
                      {o.id === "sistema" ? (
                        <span className="flex overflow-hidden rounded-[10px]">
                          <span className="w-1/2 overflow-hidden">
                            <span className="block w-[200%]">
                              <Miniatura tema={ap.temaClaro} acento={acento} />
                            </span>
                          </span>
                          <span className="w-1/2 overflow-hidden">
                            <span className="-ml-[100%] block w-[200%]">
                              <Miniatura tema={ap.temaOscuro} acento={acento} />
                            </span>
                          </span>
                        </span>
                      ) : (
                        <Miniatura tema={o.id as IdTema} acento={acento} />
                      )}
                      {elegido && (
                        <span className="absolute -top-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-accent text-accent-ink">
                          <Check size={12} strokeWidth={3} aria-hidden />
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-1 px-0.5 pb-0.5 text-[12.5px] leading-tight text-text">
                      {o.id === "sistema" && <Monitor size={12} strokeWidth={2} aria-hidden />}
                      <span className="line-clamp-2">{t?.nombre ?? "Sistema"}</span>
                    </span>
                  </>
                ),
              };
            }}
          />

          {ap.tema === "sistema" && (
            <div className="mt-3 grid gap-3 rounded-[14px] bg-surface-2 p-3">
              <div>
                <div className="etiqueta-seccion mb-1.5">De día usa</div>
                <GrupoRadio
                  etiqueta="Tema claro del modo Sistema"
                  opciones={claros}
                  valor={ap.temaClaro}
                  onCambio={(temaClaro) => cambiar({ temaClaro })}
                  className="grid grid-cols-2 gap-1.5"
                  render={chipTema}
                />
              </div>
              <div>
                <div className="etiqueta-seccion mb-1.5">De noche usa</div>
                <GrupoRadio
                  etiqueta="Tema oscuro del modo Sistema"
                  opciones={oscuros}
                  valor={ap.temaOscuro}
                  onCambio={(temaOscuro) => cambiar({ temaOscuro })}
                  className="grid grid-cols-2 gap-1.5"
                  render={chipTema}
                />
              </div>
            </div>
          )}
        </Bloque>

        <div className="border-t border-line px-3.5 py-2.5">
          <div className="flex min-h-11 items-center gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-surface-2 text-text-2">
              <MoonStar size={16} strokeWidth={2} aria-hidden />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[15px]">Oscuro de noche</span>
              <span className="text-xs text-muted">
                {ap.nocheDesde === ap.nocheHasta
                  ? "Con las dos horas iguales no se activa."
                  : `De ${hora12(ap.nocheDesde)} a ${hora12(ap.nocheHasta)} la app se ve oscura.`}
                {ap.noche && nocheActiva && " Ahora está activo."}
              </span>
            </span>
            <Interruptor activo={ap.noche} onCambio={(noche) => cambiar({ noche })} etiqueta="Oscuro de noche" />
          </div>
          {ap.noche && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(
                [
                  ["nocheDesde", "Desde"],
                  ["nocheHasta", "Hasta"],
                ] as const
              ).map(([campo, nombre]) => (
                <label key={campo} className="flex min-w-0 flex-col gap-1">
                  <span className="etiqueta-seccion">{nombre}</span>
                  <input
                    type="time"
                    value={ap[campo]}
                    onChange={(e) => esHora(e.target.value) && cambiar({ [campo]: e.target.value })}
                    className="min-h-11 w-full min-w-0 rounded-[12px] border border-line-2 bg-surface-2 px-3 text-base text-text tabular-nums"
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        <Bloque titulo="Color de la app" detalle={ACENTOS.find((a) => a.id === acento)?.nombre}>
          <GrupoRadio
            etiqueta="Color de la app"
            opciones={ACENTOS}
            valor={acento}
            onCambio={cambiarAcento}
            className="flex flex-wrap gap-1"
            render={(a, elegido) => ({
              titulo: a.nombre,
              className: "grid h-11 w-11 place-items-center rounded-full transition duration-150",
              contenido: (
                <span
                  className={`grid h-8 w-8 place-items-center rounded-full border transition duration-150 ${
                    elegido
                      ? "border-transparent shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--text)]"
                      : "border-line-2"
                  }`}
                  style={{ background: a.muestra, color: a.tinta }}
                >
                  {elegido && <Check size={16} strokeWidth={2.6} aria-hidden />}
                  <span className="sr-only">{a.nombre}</span>
                </span>
              ),
            })}
          />
        </Bloque>

        <Bloque titulo="Tamaño del texto" detalle={TAMANOS_TEXTO.find((t) => t.id === ap.texto)?.nombre}>
          <GrupoRadio
            etiqueta="Tamaño del texto"
            opciones={TAMANOS_TEXTO}
            valor={ap.texto}
            onCambio={(texto) => cambiar({ texto })}
            className="flex gap-1 rounded-[12px] border border-line bg-surface-2 p-1"
            render={(t, elegido) => ({
              titulo: t.nombre,
              className: claseSegmento(elegido),
              contenido: (
                <>
                  <span className="font-semibold" style={{ fontSize: `${15 * t.escala}px` }} aria-hidden>
                    Aa
                  </span>
                  <span className="sr-only">{t.nombre}</span>
                </>
              ),
            })}
          />
        </Bloque>

        <Bloque titulo="Densidad de las listas">
          <GrupoRadio
            etiqueta="Densidad de las listas"
            opciones={DENSIDADES}
            valor={ap.densidad}
            onCambio={(densidad) => cambiar({ densidad })}
            className="flex gap-1 rounded-[12px] border border-line bg-surface-2 p-1"
            render={(d, elegido) => {
              const Icono = d.id === "comoda" ? Rows3 : Rows4;
              return {
                className: claseSegmento(elegido),
                contenido: (
                  <>
                    <Icono size={16} strokeWidth={2} aria-hidden />
                    {d.nombre}
                  </>
                ),
              };
            }}
          />
        </Bloque>

        <Bloque titulo="Tipografía" detalle={FUENTES.find((f) => f.id === ap.fuente)?.descripcion}>
          <GrupoRadio
            etiqueta="Tipografía"
            opciones={FUENTES}
            valor={ap.fuente}
            onCambio={(fuente) => cambiar({ fuente })}
            className="grid grid-cols-3 gap-2"
            render={(f, elegido) => ({
              titulo: f.descripcion,
              className: `flex min-h-[68px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-2 transition duration-150 ${
                elegido ? "border-accent-text bg-accent-soft text-text" : "border-line-2 text-text-2 hover:bg-surface-2"
              }`,
              contenido: (
                <>
                  <span className="text-[22px] leading-none" style={{ fontFamily: `var(${f.variable})` }} aria-hidden>
                    Aa
                  </span>
                  <span className="max-w-full truncate text-[12.5px]" style={{ fontFamily: `var(${f.variable})` }}>
                    {f.nombre}
                  </span>
                </>
              ),
            })}
          />
        </Bloque>

        <div className="flex min-h-[54px] items-center gap-3 border-t border-line px-3.5 py-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-surface-2 text-text-2">
            <Sparkles size={16} strokeWidth={2} aria-hidden />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[15px]">Reducir movimiento</span>
            <span className="text-xs text-muted">
              {sistemaReduce
                ? "Tu equipo ya lo pide: las animaciones están apagadas."
                : "Quita animaciones y transiciones."}
            </span>
          </span>
          <Interruptor
            activo={ap.reducirMovimiento || sistemaReduce}
            onCambio={(v) => cambiar({ reducirMovimiento: v })}
            etiqueta="Reducir movimiento"
          />
        </div>
      </div>
    </section>
  );
}
