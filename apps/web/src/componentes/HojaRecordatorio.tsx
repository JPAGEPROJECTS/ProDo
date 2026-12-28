"use client";
// Hoja para crear o editar un recordatorio, al estilo de Samsung Reminder:
// filas de Fecha, Hora, Alerta temprana, Repetir y Pantalla completa, y una pantalla "Repetir"
// con cada cuánto y la duración (siempre, un número de veces o hasta una fecha).
import type { RecordatorioConTarea, RepeticionRecordatorio } from "@prodo/core";
import {
  AlarmClock,
  BellRing,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Repeat,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { textoDuracion, textoRepeticion, unidadRepeticion } from "@/lib/repeticion";
import { Modal } from "./Modal";
import { Interruptor } from "./ui";

export type DatosRecordatorio = {
  cuando: Date;
  repetir: RepeticionRecordatorio | null;
  repetir_cada: number;
  repetir_veces: number | null;
  repetir_hasta: string | null;
  pantalla_completa: boolean;
  /** Minutos antes para una alerta extra (solo al crear). */
  alerta_temprana: number | null;
};

type Duracion = "siempre" | "veces" | "hasta";

const OPCIONES_REPETIR: {
  r: RepeticionRecordatorio;
  antes: string;
  despues: (n: number) => string;
}[] = [
  { r: "minutos", antes: "Cada", despues: (n) => (n === 1 ? "minuto" : "minutos") },
  { r: "horas", antes: "Cada", despues: (n) => (n === 1 ? "hora" : "horas") },
  { r: "diaria", antes: "Cada", despues: (n) => (n === 1 ? "día" : "días") },
  { r: "semanal", antes: "Cada", despues: (n) => (n === 1 ? "semana" : "semanas") },
  { r: "mensual", antes: "Cada", despues: (n) => (n === 1 ? "mes" : "meses") },
  { r: "anual", antes: "Cada", despues: (n) => (n === 1 ? "año" : "años") },
];

const ALERTAS: [number | null, string][] = [
  [null, "Sin alerta temprana"],
  [5, "5 minutos antes"],
  [10, "10 minutos antes"],
  [15, "15 minutos antes"],
  [30, "30 minutos antes"],
  [60, "1 hora antes"],
  [1440, "1 día antes"],
];

const p2 = (n: number) => String(n).padStart(2, "0");
const aFecha = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const aHora = (d: Date) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;

function textoFecha(f: string) {
  const [a, m, d] = f.split("-").map(Number);
  const fecha = new Date(a, m - 1, d);
  const hoy = new Date();
  const manana = new Date();
  manana.setDate(hoy.getDate() + 1);
  if (fecha.toDateString() === hoy.toDateString()) return "Hoy";
  if (fecha.toDateString() === manana.toDateString()) return "Mañana";
  return fecha.toLocaleDateString("es", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: fecha.getFullYear() !== hoy.getFullYear() ? "numeric" : undefined,
  });
}

function textoHora(h: string) {
  const [hh, mm] = h.split(":").map(Number);
  const d = new Date();
  d.setHours(hh, mm, 0, 0);
  return d.toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" });
}

/** Número corto editable dentro de una opción (como el "1" subrayado de Samsung). */
function Numero({
  valor,
  onCambio,
  min = 1,
  max = 365,
  etiqueta,
}: {
  valor: number;
  onCambio: (n: number) => void;
  min?: number;
  max?: number;
  etiqueta: string;
}) {
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={valor}
      aria-label={etiqueta}
      onClick={(e) => e.stopPropagation()}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => onCambio(Math.min(max, Math.max(min, Number(e.target.value) || min)))}
      className="mx-1 h-11 sm:h-9 w-14 border-b-2 border-line-2 bg-transparent text-center text-base text-text tabular-nums outline-none focus:border-accent"
    />
  );
}

function Radio({
  activo,
  onElegir,
  children,
}: {
  activo: boolean;
  onElegir: () => void;
  children: ReactNode;
}) {
  return (
    <div
      role="radio"
      aria-checked={activo}
      tabIndex={0}
      onClick={onElegir}
      onKeyDown={(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), onElegir())}
      className="flex min-h-14 cursor-pointer items-center gap-4 border-t border-line px-4 first:border-t-0 transition-colors duration-150 hover:bg-surface-2"
    >
      <span
        className={`grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border-2 transition-colors duration-150 ${
          activo ? "border-accent-text" : "border-[var(--casilla-borde)]"
        }`}
        aria-hidden
      >
        {activo && <span className="h-2.5 w-2.5 rounded-full bg-accent-text" />}
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap items-center text-[16px]">{children}</span>
    </div>
  );
}

/** Fila de la hoja principal: icono, texto y, opcional, un control nativo invisible encima. */
function Fila({
  icono,
  texto,
  apagado,
  derecha,
  onClick,
  children,
}: {
  icono: ReactNode;
  texto: string;
  apagado?: boolean;
  derecha?: ReactNode;
  onClick?: () => void;
  children?: ReactNode;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className="relative flex min-h-[60px] w-full items-center gap-4 border-t border-line px-4 text-left first:border-t-0 transition-colors duration-150 hover:bg-surface-2"
    >
      <span className="shrink-0 text-text-2" aria-hidden>
        {icono}
      </span>
      <span className={`min-w-0 flex-1 text-[16px] tabular-nums ${apagado ? "text-muted" : ""}`}>
        {texto}
      </span>
      {derecha}
      {children}
    </Comp>
  );
}

export function HojaRecordatorio({
  titulo,
  inicial,
  editando,
  onGuardar,
  onCerrar,
}: {
  titulo: string;
  inicial: DatosRecordatorio;
  /** Al editar no se ofrece la alerta temprana (es un recordatorio aparte). */
  editando?: RecordatorioConTarea;
  onGuardar: (d: DatosRecordatorio) => void;
  onCerrar: () => void;
}) {
  const [pantalla, setPantalla] = useState<"principal" | "repetir">("principal");
  const [fecha, setFecha] = useState(aFecha(inicial.cuando));
  const [hora, setHora] = useState(aHora(inicial.cuando));
  const [repetir, setRepetir] = useState<RepeticionRecordatorio | null>(inicial.repetir);
  const [cada, setCada] = useState<Record<string, number>>(() =>
    Object.fromEntries(
      OPCIONES_REPETIR.map((o) => [o.r, o.r === inicial.repetir ? inicial.repetir_cada : 1]),
    ),
  );
  const [duracion, setDuracion] = useState<Duracion>(
    inicial.repetir_veces ? "veces" : inicial.repetir_hasta ? "hasta" : "siempre",
  );
  const [veces, setVeces] = useState(inicial.repetir_veces ?? 5);
  const [hasta, setHasta] = useState(() =>
    inicial.repetir_hasta
      ? aFecha(new Date(inicial.repetir_hasta))
      : aFecha(new Date(Date.now() + 7 * 86_400_000)),
  );
  const [completa, setCompleta] = useState(inicial.pantalla_completa);
  const [alerta, setAlerta] = useState<number | null>(inicial.alerta_temprana);
  const [error, setError] = useState<string | null>(null);

  const cadaActual = repetir ? (cada[repetir] ?? 1) : 1;
  const resumenRepetir = repetir
    ? [
        textoRepeticion(repetir, cadaActual),
        duracion === "veces"
          ? textoDuracion(veces, null)
          : duracion === "hasta"
            ? textoDuracion(null, `${hasta}T23:59`)
            : null,
      ]
        .filter(Boolean)
        .join(", ")
    : "No repetir";

  function guardar() {
    const cuando = new Date(`${fecha}T${hora}`);
    if (Number.isNaN(cuando.getTime())) return setError("Elige fecha y hora.");
    if (!editando && cuando.getTime() < Date.now() - 60_000)
      return setError("Esa hora ya pasó. Elige una hora futura.");
    const finHasta = new Date(`${hasta}T23:59:59`);
    if (repetir && duracion === "hasta" && finHasta < cuando)
      return setError('La fecha "hasta" debe ser después de la primera vez.');
    onGuardar({
      cuando,
      repetir,
      repetir_cada: cadaActual,
      repetir_veces: repetir && duracion === "veces" ? veces : null,
      repetir_hasta: repetir && duracion === "hasta" ? finHasta.toISOString() : null,
      pantalla_completa: completa,
      alerta_temprana: editando ? null : alerta,
    });
  }

  if (pantalla === "repetir") {
    return (
      <Modal titulo="Repetir" onCerrar={onCerrar} sinCabecera>
        <div className="-mx-1 mb-1 flex items-center gap-2">
          <button
            className="boton-icono"
            aria-label="Volver"
            onClick={() => setPantalla("principal")}
          >
            <ChevronLeft size={22} strokeWidth={1.8} />
          </button>
          <h2 className="text-[22px] font-semibold tracking-[-0.015em]">Repetir</h2>
        </div>
        <p className="mb-4 px-1 text-[15px] text-text-2">
          {repetir
            ? `Este recordatorio se repetirá ${textoRepeticion(repetir, cadaActual)!.toLowerCase()}${
                duracion === "veces"
                  ? `, ${textoDuracion(veces, null)}`
                  : duracion === "hasta"
                    ? `, ${textoDuracion(null, `${hasta}T23:59`)}`
                    : ""
              }.`
            : "Este recordatorio sonará una sola vez."}
        </p>
        <div
          role="radiogroup"
          aria-label="Cada cuánto"
          className="overflow-hidden rounded-[20px] border border-line bg-surface"
        >
          <Radio activo={!repetir} onElegir={() => setRepetir(null)}>
            No repetir
          </Radio>
          {OPCIONES_REPETIR.map((o) => (
            <Radio key={o.r} activo={repetir === o.r} onElegir={() => setRepetir(o.r)}>
              {o.antes}
              <Numero
                valor={cada[o.r] ?? 1}
                max={o.r === "minutos" ? 720 : o.r === "horas" ? 168 : 365}
                etiqueta={`Cada cuántos ${unidadRepeticion(o.r)}`}
                onCambio={(n) => {
                  setCada((c) => ({ ...c, [o.r]: n }));
                  setRepetir(o.r);
                }}
              />
              {o.despues(cada[o.r] ?? 1)}
            </Radio>
          ))}
          <Radio activo={repetir === "laborables"} onElegir={() => setRepetir("laborables")}>
            De lunes a viernes
          </Radio>
        </div>

        {repetir && (
          <>
            <h3 className="etiqueta-seccion mt-5 mb-2 pl-1">Duración</h3>
            <div
              role="radiogroup"
              aria-label="Duración"
              className="overflow-hidden rounded-[20px] border border-line bg-surface"
            >
              <Radio activo={duracion === "siempre"} onElegir={() => setDuracion("siempre")}>
                Siempre
                <span className="ml-2 text-sm text-muted">(hasta completar la tarea)</span>
              </Radio>
              <Radio activo={duracion === "veces"} onElegir={() => setDuracion("veces")}>
                Número específico de veces
                {duracion === "veces" && (
                  <>
                    <Numero valor={veces} max={999} etiqueta="Cuántas veces" onCambio={setVeces} />
                    {veces === 1 ? "vez" : "veces"}
                  </>
                )}
              </Radio>
              <Radio activo={duracion === "hasta"} onElegir={() => setDuracion("hasta")}>
                Hasta
                {duracion === "hasta" && (
                  <input
                    type="date"
                    value={hasta}
                    min={fecha}
                    aria-label="Hasta qué fecha"
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => e.target.value && setHasta(e.target.value)}
                    className="campo ml-3 !w-auto !py-1.5"
                  />
                )}
              </Radio>
            </div>
          </>
        )}
        <button className="boton-primario mt-5 w-full" onClick={() => setPantalla("principal")}>
          Listo
        </button>
      </Modal>
    );
  }

  return (
    <Modal
      titulo={editando ? "Editar recordatorio" : "Nuevo recordatorio"}
      onCerrar={onCerrar}
      sinCabecera
    >
      <p className="etiqueta-seccion mb-1 px-1">
        {editando ? "Editar recordatorio" : "Nuevo recordatorio"}
      </p>
      <h2 className="mb-4 line-clamp-2 px-1 text-[22px] font-semibold tracking-[-0.015em]">
        {titulo}
      </h2>
      <div className="overflow-hidden rounded-[20px] border border-line bg-surface">
        <Fila icono={<CalendarDays size={22} strokeWidth={1.8} />} texto={textoFecha(fecha)}>
          <input
            type="date"
            value={fecha}
            onChange={(e) => e.target.value && setFecha(e.target.value)}
            aria-label="Fecha"
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </Fila>
        <Fila icono={<Clock size={22} strokeWidth={1.8} />} texto={textoHora(hora)}>
          <input
            type="time"
            value={hora}
            onChange={(e) => e.target.value && setHora(e.target.value)}
            aria-label="Hora"
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </Fila>
        {!editando && (
          <Fila
            icono={<BellRing size={22} strokeWidth={1.8} />}
            texto={ALERTAS.find(([m]) => m === alerta)?.[1] ?? "Sin alerta temprana"}
            apagado={alerta === null}
          >
            <select
              value={alerta ?? ""}
              onChange={(e) => setAlerta(e.target.value ? Number(e.target.value) : null)}
              aria-label="Alerta temprana"
              className="absolute inset-0 cursor-pointer opacity-0"
            >
              {ALERTAS.map(([m, t]) => (
                <option key={t} value={m ?? ""}>
                  {t}
                </option>
              ))}
            </select>
          </Fila>
        )}
        <Fila
          icono={<Repeat size={22} strokeWidth={1.8} />}
          texto={resumenRepetir}
          apagado={!repetir}
          onClick={() => setPantalla("repetir")}
          derecha={<ChevronRight size={18} strokeWidth={1.8} className="text-muted" aria-hidden />}
        />
        <Fila
          icono={<AlarmClock size={22} strokeWidth={1.8} />}
          texto={completa ? "Pantalla completa con alarma" : "Aviso normal"}
          derecha={
            <Interruptor
              activo={completa}
              onCambio={setCompleta}
              etiqueta="Pantalla completa con alarma"
            />
          }
        />
      </div>
      <p className="mt-2 px-1 text-xs text-muted">
        La pantalla completa suena en el teléfono Android aunque esté bloqueado.
      </p>
      {error && (
        <p className="mt-3 rounded-xl bg-overdue-soft px-3 py-2 text-sm text-overdue" role="alert">
          {error}
        </p>
      )}
      <div className="mx-auto mt-5 flex h-14 max-w-xs items-center rounded-full border border-line-2 bg-surface-2">
        <button
          className="h-full flex-1 rounded-l-full text-[16px] font-semibold text-text-2 transition-colors hover:bg-surface-3"
          onClick={onCerrar}
        >
          Cancelar
        </button>
        <span className="h-6 w-px bg-line-2" aria-hidden />
        <button
          className="h-full flex-1 rounded-r-full text-[16px] font-semibold text-accent-text transition-colors hover:bg-surface-3"
          onClick={guardar}
        >
          Guardar
        </button>
      </div>
    </Modal>
  );
}
