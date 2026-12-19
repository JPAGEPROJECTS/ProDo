"use client";
// Recordatorios personales de una tarea: varios, con repetición y opción de pantalla completa.
import type { RecordatorioConTarea } from "@prodo/core";
import { AlarmClock, Bell, Plus, Repeat, X } from "lucide-react";
import { useState } from "react";
import { claves, useMutarAccion, usePerfil, useRecordatorios } from "@/lib/datos";
import {
  NOMBRE_REPETICION_RECORDATORIO,
  REPETICIONES_RECORDATORIO,
  textoRepeticion,
  unidadRepeticion,
} from "@/lib/repeticion";

function aLocal(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function textoCuando(iso: string) {
  const d = new Date(iso);
  const hoy = new Date();
  const manana = new Date();
  manana.setDate(hoy.getDate() + 1);
  const hora = d.toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === hoy.toDateString()) return `Hoy, ${hora}`;
  if (d.toDateString() === manana.toDateString()) return `Mañana, ${hora}`;
  return `${d.toLocaleDateString("es", { weekday: "short", day: "numeric", month: "short" })}, ${hora}`;
}

/** Atajos para agregar rápido: una sola vez. */
function atajos(fechaLimite: string | null) {
  const ahora = Date.now();
  const hoyA = (h: number) => {
    const d = new Date();
    d.setHours(h, 0, 0, 0);
    return d;
  };
  const manana9 = hoyA(9);
  manana9.setDate(manana9.getDate() + 1);
  // Próximo lunes a las 9:00 (si hoy es lunes, el de la semana que viene)
  const lunes9 = hoyA(9);
  lunes9.setDate(lunes9.getDate() + (((8 - lunes9.getDay()) % 7) || 7));
  const l: { texto: string; cuando: Date }[] = [
    { texto: "En 5 min", cuando: new Date(ahora + 5 * 60_000) },
    { texto: "En 15 min", cuando: new Date(ahora + 15 * 60_000) },
    { texto: "En 30 min", cuando: new Date(ahora + 30 * 60_000) },
    { texto: "En 1 hora", cuando: new Date(ahora + 60 * 60_000) },
    { texto: "En 3 horas", cuando: new Date(ahora + 3 * 60 * 60_000) },
  ];
  if (hoyA(18).getTime() - ahora > 30 * 60_000) l.push({ texto: "Esta tarde 18:00", cuando: hoyA(18) });
  else if (hoyA(21).getTime() - ahora > 30 * 60_000) l.push({ texto: "Esta noche 21:00", cuando: hoyA(21) });
  l.push({ texto: "Mañana 9:00", cuando: manana9 });
  l.push({ texto: "Lunes 9:00", cuando: lunes9 });
  if (fechaLimite) {
    const f = Date.parse(fechaLimite);
    for (const [texto, min] of [
      ["1 día antes", 1440],
      ["1 hora antes", 60],
      ["30 min antes", 30],
      ["15 min antes", 15],
      ["A la hora límite", 0],
    ] as const) {
      if (f - min * 60_000 > ahora) l.push({ texto, cuando: new Date(f - min * 60_000) });
    }
  }
  return l;
}

/** Atajos que se repiten hasta completar la tarea (empiezan dentro de un intervalo). */
const ATAJOS_REPETIR: { texto: string; repetir: "minutos" | "horas"; cada: number }[] = [
  { texto: "Cada 5 min", repetir: "minutos", cada: 5 },
  { texto: "Cada 15 min", repetir: "minutos", cada: 15 },
  { texto: "Cada 30 min", repetir: "minutos", cada: 30 },
  { texto: "Cada hora", repetir: "horas", cada: 1 },
  { texto: "Cada 2 horas", repetir: "horas", cada: 2 },
];

/** Los lectores también pueden ponerse recordatorios: son personales. */
export function RecordatoriosTarea({
  tareaId,
  fechaLimite,
}: {
  tareaId: string;
  fechaLimite: string | null;
}) {
  const { data: lista = [] } = useRecordatorios(tareaId);
  const { data: perfil } = usePerfil();
  const mutar = useMutarAccion([claves.recordatorios()]);
  const [abierto, setAbierto] = useState(false);
  const pantallaPorDefecto = perfil?.recordatorio_pantalla_completa ?? true;
  const [cuando, setCuando] = useState("");
  const [repetir, setRepetir] = useState("");
  const [cada, setCada] = useState(1);
  const [pantalla, setPantalla] = useState(pantallaPorDefecto);

  const activos = lista.filter((r) => !r.enviado);

  function poner(fecha: Date, extra: Record<string, unknown> = {}) {
    mutar.mutate({
      nombre: "poner_recordatorio",
      args: {
        tarea_id: tareaId,
        cuando: fecha.toISOString(),
        pantalla_completa: pantallaPorDefecto,
        ...extra,
      },
    });
  }

  function abrirFormulario() {
    const d = new Date(Date.now() + 60 * 60_000);
    d.setMinutes(0, 0, 0);
    setCuando(aLocal(d));
    setRepetir("");
    setCada(1);
    setPantalla(pantallaPorDefecto);
    setAbierto(true);
  }

  function guardar() {
    if (!cuando) return;
    poner(new Date(cuando), {
      repetir: repetir || null,
      repetir_cada: repetir === "minutos" ? Math.max(5, cada) : cada,
      pantalla_completa: pantalla,
    });
    setAbierto(false);
  }

  const alternarPantalla = (r: RecordatorioConTarea) =>
    mutar.mutate({
      nombre: "editar_recordatorio",
      args: { id: r.id, pantalla_completa: !r.pantalla_completa },
    });

  return (
    <div className="grid gap-2">
      <span className="etiqueta-seccion">Mis recordatorios</span>
      {activos.length > 0 && (
        <ul className="grid gap-1.5">
          {activos.map((r) => (
            <li
              key={r.id}
              className="flex min-h-12 items-center gap-2 rounded-xl border border-line bg-surface-2 py-1 pr-1 pl-3"
            >
              <Bell size={16} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium tabular-nums">
                  {textoCuando(r.cuando)}
                </div>
                {textoRepeticion(r.repetir, r.repetir_cada) && (
                  <div className="text-xs text-muted">
                    {textoRepeticion(r.repetir, r.repetir_cada)}
                  </div>
                )}
              </div>
              <button
                className={`boton-icono ${r.pantalla_completa ? "!text-accent-text" : ""}`}
                aria-label={
                  r.pantalla_completa
                    ? "Sale a pantalla completa. Tocar para aviso normal"
                    : "Aviso normal. Tocar para pantalla completa"
                }
                aria-pressed={r.pantalla_completa}
                title={r.pantalla_completa ? "Pantalla completa con alarma" : "Aviso normal"}
                onClick={() => alternarPantalla(r)}
              >
                <AlarmClock size={18} strokeWidth={1.8} />
              </button>
              <button
                className="boton-icono"
                aria-label="Quitar recordatorio"
                onClick={() => mutar.mutate({ nombre: "quitar_recordatorio", args: { id: r.id } })}
              >
                <X size={18} strokeWidth={1.8} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {!abierto && (
        <div className="flex flex-wrap gap-1.5">
          {atajos(fechaLimite).map((a) => (
            <button
              key={a.texto}
              className="inline-flex min-h-11 items-center rounded-lg border border-line bg-surface-2 px-3 text-sm text-text-2 tabular-nums transition hover:bg-surface-3 active:bg-surface-3"
              onClick={() => poner(a.cuando)}
            >
              {a.texto}
            </button>
          ))}
        </div>
      )}
      {!abierto && (
        <div className="flex flex-wrap gap-1.5" aria-label="Recordatorios que se repiten">
          {ATAJOS_REPETIR.map((a) => (
            <button
              key={a.texto}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-sm text-text-2 tabular-nums transition hover:bg-surface-3 active:bg-surface-3"
              title="Suena hasta que completes la tarea"
              onClick={() =>
                poner(
                  new Date(Date.now() + (a.repetir === "minutos" ? a.cada : a.cada * 60) * 60_000),
                  { repetir: a.repetir, repetir_cada: a.cada },
                )
              }
            >
              <Repeat size={14} strokeWidth={2} aria-hidden />
              {a.texto}
            </button>
          ))}
          <button
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-dashed border-line-2 px-3 text-sm font-medium text-text-2 transition hover:bg-surface-2"
            onClick={abrirFormulario}
          >
            <Plus size={16} strokeWidth={1.8} aria-hidden />
            Personalizado
          </button>
        </div>
      )}

      {abierto && (
        <div className="grid gap-3 rounded-[14px] border border-line bg-surface-2 p-3">
          <label className="grid gap-1">
            <span className="text-xs font-medium text-muted">Fecha y hora</span>
            <input
              type="datetime-local"
              className="campo"
              value={cuando}
              onChange={(e) => setCuando(e.target.value)}
            />
          </label>
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <label className="grid gap-1">
              <span className="text-xs font-medium text-muted">Repetir</span>
              <select
                className="campo"
                value={repetir}
                onChange={(e) => {
                  setRepetir(e.target.value);
                  if (e.target.value === "minutos" && cada < 5) setCada(5);
                }}
              >
                <option value="">Una sola vez</option>
                {REPETICIONES_RECORDATORIO.map((r) => (
                  <option key={r} value={r}>
                    {NOMBRE_REPETICION_RECORDATORIO[r]}
                  </option>
                ))}
              </select>
            </label>
            {repetir && repetir !== "laborables" && (
              <label className="grid w-28 gap-1">
                <span className="text-xs font-medium text-muted">Cada ({unidadRepeticion(repetir)})</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={repetir === "minutos" ? 5 : 1}
                  max={365}
                  className="campo tabular-nums"
                  value={cada}
                  onChange={(e) => setCada(Math.min(365, Math.max(1, Number(e.target.value) || 1)))}
                />
              </label>
            )}
          </div>
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
            <span className="text-sm">
              Pantalla completa con alarma
              <span className="block text-xs text-muted">
                En el teléfono, aunque esté bloqueado
              </span>
            </span>
            <input
              type="checkbox"
              className="h-5 w-5 accent-[var(--accent)]"
              checked={pantalla}
              onChange={(e) => setPantalla(e.target.checked)}
            />
          </label>
          <div className="flex gap-2">
            <button className="boton-suave flex-1" onClick={() => setAbierto(false)}>
              Cancelar
            </button>
            <button className="boton-primario flex-1" disabled={!cuando} onClick={guardar}>
              Agregar
            </button>
          </div>
        </div>
      )}
      <p className="text-xs text-muted">
        Solo te suenan a ti. Los que se repiten (cada 5 min, cada hora…) paran al completar la tarea.
      </p>
    </div>
  );
}
