"use client";
// Ajustes → Recordatorios: aviso automático, pantalla completa, posponer y permisos de Android.
import type { Perfil } from "@prodo/core";
import {
  AlarmClock,
  BellRing,
  ChevronRight,
  Clock,
  Maximize,
  Play,
  ShieldCheck,
  Timer,
} from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { mostrarAlerta, ProdoAlarmas, type EstadoPermisos, type TipoPermiso } from "@/lib/alarmas";
import { esNativo } from "@/lib/plataforma";
import { Interruptor } from "./ui";

const ANTES: [number | null, string][] = [
  [null, "Sin aviso automático"],
  [0, "A la hora de la fecha"],
  [5, "5 min antes"],
  [10, "10 min antes"],
  [15, "15 min antes"],
  [30, "30 min antes"],
  [60, "1 hora antes"],
  [120, "2 horas antes"],
  [1440, "1 día antes"],
];
const POSPONER = [5, 10, 15, 30, 60];

const PERMISOS: [TipoPermiso, string][] = [
  ["notificaciones", "Notificaciones"],
  ["alarmasExactas", "Alarmas a la hora exacta"],
  ["pantallaCompleta", "Mostrar a pantalla completa"],
];

function FilaSelect({
  icono,
  texto,
  valor,
  children,
  onCambio,
}: {
  icono: ReactNode;
  texto: string;
  valor: string;
  children: ReactNode;
  onCambio: (v: string) => void;
}) {
  return (
    <div className="relative flex min-h-[54px] items-center gap-3 border-t border-line px-3.5 first:border-t-0">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-surface-2 text-text-2">
        {icono}
      </span>
      <span className="min-w-0 flex-1 text-[15px]">{texto}</span>
      <span className="flex min-w-0 items-center justify-end gap-1 text-right text-sm text-muted">
        {valor}
        <ChevronRight size={14} strokeWidth={2} className="shrink-0" />
      </span>
      <select
        className="absolute inset-0 cursor-pointer opacity-0"
        aria-label={texto}
        onChange={(e) => onCambio(e.target.value)}
        value=""
      >
        <option value="" disabled>
          {texto}
        </option>
        {children}
      </select>
    </div>
  );
}

export function AjustesRecordatorios({
  perfil,
  guardar,
}: {
  perfil: Perfil | null | undefined;
  guardar: (c: Partial<Perfil>) => void;
}) {
  const nativo = esNativo();
  const [permisos, setPermisos] = useState<EstadoPermisos | null>(null);
  const antes = perfil ? perfil.recordatorio_antes : 60;
  const pantalla = perfil?.recordatorio_pantalla_completa ?? true;
  const posponer = perfil?.posponer_min ?? 10;

  const leerPermisos = useCallback(() => {
    if (nativo)
      ProdoAlarmas.estado()
        .then(setPermisos)
        .catch(() => {});
  }, [nativo]);

  // Al volver de los ajustes del sistema se actualiza el estado de los permisos
  useEffect(() => {
    leerPermisos();
    const f = () => document.visibilityState === "visible" && leerPermisos();
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [leerPermisos]);

  function probar() {
    if (nativo) {
      ProdoAlarmas.probar({ pantallaCompleta: pantalla }).catch(() => {});
      return;
    }
    mostrarAlerta({
      id: `prueba:${Date.now()}`,
      tareaId: "",
      titulo: "Recordatorio de prueba",
      cuerpo: "Así se verán tus recordatorios",
      cuando: Date.now(),
      pantallaCompleta: true,
      posponerMin: posponer,
    });
  }

  return (
    <section className="mx-4 mb-[18px]">
      <h2 className="etiqueta-seccion mb-2.5 pl-1">Recordatorios</h2>
      <div className="overflow-hidden rounded-[20px] border border-line bg-surface">
        <FilaSelect
          icono={<Timer size={16} strokeWidth={2} />}
          texto="Aviso automático"
          valor={ANTES.find(([m]) => m === antes)?.[1] ?? `${antes} min antes`}
          onCambio={(v) => guardar({ recordatorio_antes: v === "no" ? null : Number(v) })}
        >
          {ANTES.map(([m, t]) => (
            <option key={t} value={m === null ? "no" : m}>
              {t}
            </option>
          ))}
        </FilaSelect>
        <div className="flex min-h-[54px] items-center gap-3 border-t border-line px-3.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-surface-2 text-text-2">
            <Maximize size={16} strokeWidth={2} />
          </span>
          <span className="flex-1 text-[15px]">
            Pantalla completa con alarma
            <span className="block text-xs text-muted">Para los recordatorios nuevos</span>
          </span>
          <Interruptor
            activo={pantalla}
            onCambio={(v) => guardar({ recordatorio_pantalla_completa: v })}
            etiqueta="Pantalla completa con alarma"
          />
        </div>
        <FilaSelect
          icono={<Clock size={16} strokeWidth={2} />}
          texto="Posponer"
          valor={`${posponer} min`}
          onCambio={(v) => guardar({ posponer_min: Number(v) })}
        >
          {POSPONER.map((m) => (
            <option key={m} value={m}>
              {m} min
            </option>
          ))}
        </FilaSelect>
        <button
          className="flex min-h-[54px] w-full items-center gap-3 border-t border-line px-3.5 text-left transition hover:bg-surface-2"
          onClick={probar}
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-accent-soft text-accent-text">
            <Play size={16} strokeWidth={2} />
          </span>
          <span className="flex-1 text-[15px]">
            Probar recordatorio
            <span className="block text-xs text-muted">
              {nativo
                ? "Suena en 5 segundos: bloquea el teléfono para verlo"
                : "Se muestra ahora en esta pantalla"}
            </span>
          </span>
          <ChevronRight size={16} strokeWidth={2} className="text-muted" />
        </button>
      </div>

      {nativo && (
        <div className="mt-3 overflow-hidden rounded-[20px] border border-line bg-surface">
          {PERMISOS.map(([tipo, texto]) => {
            const ok = permisos?.[tipo];
            return (
              <button
                key={tipo}
                className="flex min-h-[54px] w-full items-center gap-3 border-t border-line px-3.5 text-left transition first:border-t-0 hover:bg-surface-2"
                onClick={() =>
                  ProdoAlarmas.pedirPermiso({ tipo })
                    .then(setPermisos)
                    .catch(() => {})
                }
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-surface-2 text-text-2">
                  {tipo === "notificaciones" ? (
                    <BellRing size={16} strokeWidth={2} />
                  ) : tipo === "alarmasExactas" ? (
                    <AlarmClock size={16} strokeWidth={2} />
                  ) : (
                    <ShieldCheck size={16} strokeWidth={2} />
                  )}
                </span>
                <span className="flex-1 text-[15px]">{texto}</span>
                {ok === undefined ? null : ok ? (
                  <span className="chip !bg-accent-soft !text-accent-text">Permitido</span>
                ) : (
                  <span className="chip !bg-overdue-soft !text-overdue">Permitir</span>
                )}
              </button>
            );
          })}
        </div>
      )}
      <p className="mt-2 px-1 text-xs text-muted">
        {nativo
          ? "Con los tres permisos, los recordatorios suenan a la hora exacta y salen a pantalla completa aunque el teléfono esté bloqueado."
          : "En la web salen en pantalla con la app abierta. En el teléfono Android suenan aunque la app esté cerrada."}
      </p>
    </section>
  );
}
