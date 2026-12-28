"use client";
// Recordatorio a pantalla completa dentro de la app (web). En el APK lo muestra Android
// (AlarmaActivity), incluso con el teléfono bloqueado.
import { AlarmClock, Check, Clock, ExternalLink, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cerrarAlerta, useAlertaActual } from "@/lib/alarmas";
import { claves, useAccion } from "@/lib/datos";
import { navegar } from "@/lib/ruta";
import { useQueryClient } from "@tanstack/react-query";

/** Pitido suave repetido mientras la alerta está abierta (si el navegador deja reproducir sonido). */
function usePitido(activo: boolean) {
  useEffect(() => {
    if (!activo) return;
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }
    const sonar = () => {
      if (!ctx || ctx.state === "closed") return;
      const t = ctx.currentTime;
      for (const [i, f] of [880, 1175].entries()) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + i * 0.18);
        g.gain.exponentialRampToValueAtTime(0.18, t + i * 0.18 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.16);
        o.connect(g).connect(ctx.destination);
        o.start(t + i * 0.18);
        o.stop(t + i * 0.18 + 0.17);
      }
    };
    sonar();
    const cada = setInterval(sonar, 2500);
    const fin = setTimeout(() => clearInterval(cada), 60_000);
    return () => {
      clearInterval(cada);
      clearTimeout(fin);
      ctx?.close().catch(() => {});
    };
  }, [activo]);
}

export function AlertaRecordatorio() {
  const alerta = useAlertaActual();
  const accion = useAccion();
  const qc = useQueryClient();
  const [ahora, setAhora] = useState(() => new Date());
  const [ocupado, setOcupado] = useState(false);
  const primerBoton = useRef<HTMLButtonElement>(null);
  usePitido(Boolean(alerta));

  useEffect(() => {
    if (!alerta) return;
    primerBoton.current?.focus();
    const cada = setInterval(() => setAhora(new Date()), 10_000);
    return () => clearInterval(cada);
  }, [alerta]);

  if (!alerta) return null;

  const listo = () => {
    setOcupado(false);
    cerrarAlerta(alerta.id);
    qc.invalidateQueries({ queryKey: claves.recordatorios() });
  };

  async function completar() {
    setOcupado(true);
    await accion("editar_tarea", { id: alerta!.tareaId, completada: true }).catch(() => {});
    qc.invalidateQueries({ queryKey: ["tareas"] });
    qc.invalidateQueries({ queryKey: ["tarea", alerta!.tareaId] });
    listo();
  }

  async function posponer() {
    setOcupado(true);
    await accion("poner_recordatorio", {
      tarea_id: alerta!.tareaId,
      cuando: new Date(Date.now() + alerta!.posponerMin * 60_000).toISOString(),
      pantalla_completa: alerta!.pantallaCompleta,
    }).catch(() => {});
    listo();
  }

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="alerta-titulo"
      className="fixed inset-0 z-[80] flex flex-col overflow-y-auto bg-bg px-6"
      style={{
        paddingTop: "max(32px, env(safe-area-inset-top))",
        paddingBottom: "max(24px, env(safe-area-inset-bottom))",
      }}
      onKeyDown={(e) => e.key === "Escape" && listo()}
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
        <div className="mb-6 grid h-14 w-14 place-items-center rounded-[14px] bg-accent-soft text-accent-text">
          <AlarmClock size={28} strokeWidth={1.8} aria-hidden />
        </div>
        <div className="etiqueta-seccion">Recordatorio</div>
        <div className="mt-2 text-5xl font-semibold tracking-[-0.03em] tabular-nums">
          {ahora.toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" })}
        </div>
        <h2
          id="alerta-titulo"
          className="titulo-display mt-6 line-clamp-3 text-[34px] leading-[1.1] break-words"
        >
          {alerta.titulo}
        </h2>
        <p className="mt-2 text-text-2">{alerta.cuerpo}</p>
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-2.5">
        {alerta.tareaId && (
          <>
            <button
              ref={primerBoton}
              disabled={ocupado}
              className="boton-primario min-h-14 gap-2"
              onClick={completar}
            >
              <Check size={20} strokeWidth={2} aria-hidden />
              Completar
            </button>
            <button disabled={ocupado} className="boton-suave min-h-14 gap-2" onClick={posponer}>
              <Clock size={20} strokeWidth={1.8} aria-hidden />
              Posponer {alerta.posponerMin} min
            </button>
            <button
              disabled={ocupado}
              className="boton-suave min-h-14 gap-2"
              onClick={() => {
                navegar({ tarea: alerta.tareaId });
                listo();
              }}
            >
              <ExternalLink size={20} strokeWidth={1.8} aria-hidden />
              Abrir tarea
            </button>
          </>
        )}
        <button
          disabled={ocupado}
          className="inline-flex min-h-12 items-center justify-center gap-2 text-sm font-medium text-muted hover:text-text"
          onClick={listo}
        >
          <X size={18} strokeWidth={1.8} aria-hidden />
          Descartar
        </button>
      </div>
    </div>
  );
}
