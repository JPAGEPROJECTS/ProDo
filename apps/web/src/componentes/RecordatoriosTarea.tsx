"use client";
// Recordatorios personales de una tarea: varios, con repetición (cada cuánto y cuánto dura)
// y opción de pantalla completa. Se crean y editan en una hoja al estilo de Samsung Reminder.
import type { RecordatorioConTarea, RepeticionRecordatorio } from "@prodo/core";
import { AlarmClock, Bell, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { claves, useMutarAccion, usePerfil, useRecordatorios } from "@/lib/datos";
import { textoDuracion, textoRepeticion } from "@/lib/repeticion";
import { HojaRecordatorio, type DatosRecordatorio } from "./HojaRecordatorio";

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

/** "Sonará en 5 min", "Sonará en 2 h 10 min", "Sonará en 3 días". */
function textoFalta(iso: string, ahora: number) {
  const min = Math.ceil((Date.parse(iso) - ahora) / 60_000);
  if (min <= 0) return "Sonando ahora";
  if (min < 60) return `Sonará en ${min} min`;
  if (min < 24 * 60) return `Sonará en ${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
  const dias = Math.round(min / (24 * 60));
  return `Sonará en ${dias} ${dias === 1 ? "día" : "días"}`;
}

/** La hora actual, renovada cada 15 s para que la cuenta no se quede vieja. */
function useAhora() {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const cada = setInterval(() => setAhora(Date.now()), 15_000);
    return () => clearInterval(cada);
  }, []);
  return ahora;
}

/** Atajos para agregar rápido: suenan una sola vez. */
function atajos(fechaLimite: string | null) {
  const ahora = Date.now();
  const hoyA = (h: number) => {
    const d = new Date();
    d.setHours(h, 0, 0, 0);
    return d;
  };
  const manana9 = hoyA(9);
  manana9.setDate(manana9.getDate() + 1);
  const l: { texto: string; cuando: Date }[] = [
    { texto: "En 5 min", cuando: new Date(ahora + 5 * 60_000) },
    { texto: "En 15 min", cuando: new Date(ahora + 15 * 60_000) },
    { texto: "En 30 min", cuando: new Date(ahora + 30 * 60_000) },
    { texto: "En 1 hora", cuando: new Date(ahora + 60 * 60_000) },
  ];
  if (hoyA(18).getTime() - ahora > 30 * 60_000)
    l.push({ texto: "Esta tarde 18:00", cuando: hoyA(18) });
  else if (hoyA(21).getTime() - ahora > 30 * 60_000)
    l.push({ texto: "Esta noche 21:00", cuando: hoyA(21) });
  l.push({ texto: "Mañana 9:00", cuando: manana9 });
  if (fechaLimite) {
    const f = Date.parse(fechaLimite);
    for (const [texto, min] of [
      ["1 hora antes", 60],
      ["A la hora límite", 0],
    ] as const) {
      if (f - min * 60_000 > ahora) l.push({ texto, cuando: new Date(f - min * 60_000) });
    }
  }
  return l;
}

/** Los lectores también pueden ponerse recordatorios: son personales. */
export function RecordatoriosTarea({
  tareaId,
  titulo,
  fechaLimite,
}: {
  tareaId: string;
  titulo: string;
  fechaLimite: string | null;
}) {
  const { data: lista = [] } = useRecordatorios(tareaId);
  const { data: perfil } = usePerfil();
  const mutar = useMutarAccion([claves.recordatorios()]);
  // null = cerrada; "nuevo" = crear; o el recordatorio que se edita
  const [hoja, setHoja] = useState<"nuevo" | RecordatorioConTarea | null>(null);
  const [inicialHoja, setInicialHoja] = useState<DatosRecordatorio | null>(null);
  const pantallaPorDefecto = perfil?.recordatorio_pantalla_completa ?? true;

  const activos = lista.filter((r) => !r.enviado);
  const ahora = useAhora();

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

  function inicialNuevo(): DatosRecordatorio {
    // Por defecto: la hora límite si está en el futuro; si no, la próxima hora en punto
    const limite = fechaLimite ? new Date(fechaLimite) : null;
    const d = limite && limite.getTime() > Date.now() ? limite : new Date(Date.now() + 60 * 60_000);
    if (d !== limite) d.setMinutes(0, 0, 0);
    return {
      cuando: d,
      repetir: null,
      repetir_cada: 1,
      repetir_veces: null,
      repetir_hasta: null,
      pantalla_completa: pantallaPorDefecto,
      alerta_temprana: null,
    };
  }

  function inicialDe(r: RecordatorioConTarea): DatosRecordatorio {
    return {
      cuando: new Date(r.cuando),
      repetir: (r.repetir as RepeticionRecordatorio | null) ?? null,
      repetir_cada: r.repetir_cada,
      repetir_veces: r.repetir_veces ?? null,
      repetir_hasta: r.repetir_hasta ?? null,
      pantalla_completa: r.pantalla_completa,
      alerta_temprana: null,
    };
  }

  function guardar(d: DatosRecordatorio) {
    const datos = {
      cuando: d.cuando.toISOString(),
      repetir: d.repetir,
      repetir_cada: d.repetir_cada,
      repetir_veces: d.repetir_veces,
      repetir_hasta: d.repetir_hasta,
      pantalla_completa: d.pantalla_completa,
    };
    if (hoja && hoja !== "nuevo") {
      mutar.mutate({ nombre: "editar_recordatorio", args: { id: hoja.id, ...datos } });
    } else {
      mutar.mutate({ nombre: "poner_recordatorio", args: { tarea_id: tareaId, ...datos } });
      // Alerta temprana: un aviso aparte, una sola vez, unos minutos antes
      if (d.alerta_temprana) {
        const antes = new Date(d.cuando.getTime() - d.alerta_temprana * 60_000);
        if (antes.getTime() > Date.now()) poner(antes, { pantalla_completa: false });
      }
    }
    setHoja(null);
  }

  return (
    <div className="grid gap-2">
      <span className="etiqueta-seccion">Mis recordatorios</span>
      {activos.length > 0 && (
        <ul className="grid gap-1.5">
          {activos.map((r) => {
            const repeticion = textoRepeticion(r.repetir, r.repetir_cada);
            const duracion = r.repetir ? textoDuracion(r.repetir_veces, r.repetir_hasta) : null;
            return (
              <li
                key={r.id}
                className="flex min-h-14 items-center gap-1 rounded-xl border border-line bg-surface-2 pr-1"
              >
                <button
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-l-xl pl-3 text-left transition-colors duration-150 hover:bg-surface-3"
                  onClick={() => setHoja(r)}
                  aria-label={`Editar recordatorio de ${textoCuando(r.cuando)}`}
                >
                  <Bell size={18} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium tabular-nums">
                      {textoCuando(r.cuando)}
                    </span>
                    <span className="block truncate text-xs text-accent-text tabular-nums">
                      {/* Recién creado, "ahora" puede ir unos segundos atrás */}
                      {textoFalta(r.cuando, Math.max(ahora, Date.parse(r.creado_en ?? "") || 0))}
                    </span>
                    {repeticion && (
                      <span className="block truncate text-xs text-muted tabular-nums">
                        {repeticion}
                        {duracion ? `, ${duracion}` : ""}
                      </span>
                    )}
                  </span>
                </button>
                <span
                  className={`grid h-11 w-8 place-items-center ${r.pantalla_completa ? "text-accent-text" : "text-muted"}`}
                  title={r.pantalla_completa ? "Pantalla completa con alarma" : "Aviso normal"}
                  aria-label={r.pantalla_completa ? "Pantalla completa" : "Aviso normal"}
                  role="img"
                >
                  <AlarmClock size={16} strokeWidth={1.8} />
                </span>
                <button
                  className="boton-icono"
                  aria-label="Quitar recordatorio"
                  onClick={() =>
                    mutar.mutate({ nombre: "quitar_recordatorio", args: { id: r.id } })
                  }
                >
                  <X size={18} strokeWidth={1.8} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <button
        className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-dashed border-line-2 text-[15px] font-medium text-text-2 transition-colors duration-150 hover:bg-surface-2"
        onClick={() => {
          setInicialHoja(inicialNuevo());
          setHoja("nuevo");
        }}
      >
        <Plus size={18} strokeWidth={1.8} aria-hidden />
        Nuevo recordatorio
      </button>
      <div className="flex flex-wrap gap-1.5" aria-label="Atajos de una sola vez">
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
      <p className="text-xs text-muted">
        Solo te suenan a ti. Toca uno para cambiarlo. Los que se repiten paran al completar la
        tarea.
      </p>

      {hoja && (
        <HojaRecordatorio
          key={hoja === "nuevo" ? "nuevo" : hoja.id}
          titulo={titulo}
          inicial={hoja === "nuevo" ? inicialHoja! : inicialDe(hoja)}
          editando={hoja === "nuevo" ? undefined : hoja}
          onGuardar={guardar}
          onCerrar={() => setHoja(null)}
        />
      )}
    </div>
  );
}
