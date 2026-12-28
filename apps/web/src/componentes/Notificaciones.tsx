"use client";
import { type Notificacion } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, CircleCheck, Share2, SquareCheck, UserCheck } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { claves, useAccion, useNotificaciones } from "@/lib/datos";
import { abrirUrlNotificacion } from "@/lib/ruta";
import { CabeceraPagina, Vacio } from "./ui";

const TIPO: Record<string, { icono: ReactNode; fondo: string; color: string; nombre: string }> = {
  recordatorio: {
    icono: <Bell size={20} strokeWidth={1.8} />,
    fondo: "var(--accent-soft)",
    color: "var(--accent-text)",
    nombre: "Recordatorio",
  },
  asignada: {
    icono: <UserCheck size={20} strokeWidth={1.8} />,
    fondo: "color-mix(in srgb, var(--c-sky) 13%, transparent)",
    color: "var(--c-sky)",
    nombre: "Asignación",
  },
  completada: {
    icono: <CircleCheck size={20} strokeWidth={1.8} />,
    fondo: "color-mix(in srgb, var(--c-mint) 13%, transparent)",
    color: "var(--c-mint)",
    nombre: "Completada",
  },
  compartido: {
    icono: <Share2 size={20} strokeWidth={1.8} />,
    fondo: "color-mix(in srgb, var(--c-violet) 13%, transparent)",
    color: "var(--c-violet)",
    nombre: "Compartido",
  },
};

function grupoDia(iso: string) {
  const d = new Date(iso);
  const hoy = new Date();
  const ayer = new Date();
  ayer.setDate(hoy.getDate() - 1);
  if (d.toDateString() === hoy.toDateString()) return "Hoy";
  if (d.toDateString() === ayer.toDateString()) return "Ayer";
  return "Antes";
}

/** Pantalla completa de notificaciones (antes era un menú desplegable). */
export function Notificaciones({ onCerrar }: { onCerrar: () => void }) {
  const { data: lista = [], isLoading } = useNotificaciones();
  const qc = useQueryClient();
  const accion = useAccion();
  const [soloSinLeer, setSoloSinLeer] = useState(false);
  const sinLeer = lista.filter((n) => !n.leida).length;
  const visibles = soloSinLeer ? lista.filter((n) => !n.leida) : lista;

  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onCerrar]);

  async function leer(ids?: string[]) {
    await accion("marcar_leidas", { ids }).catch(() => null);
    qc.invalidateQueries({ queryKey: claves.notificaciones });
  }

  const grupos = new Map<string, Notificacion[]>();
  for (const n of visibles) {
    const k = grupoDia(n.creado_en);
    grupos.set(k, [...(grupos.get(k) ?? []), n]);
  }

  return (
    <div
      className="animar-aparecer fixed inset-0 z-50 overflow-y-auto bg-bg"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Notificaciones"
    >
      <div className="mx-auto max-w-xl pb-10">
        <CabeceraPagina
          titulo="Notificaciones"
          onAtras={onCerrar}
          derecha={
            sinLeer > 0 && (
              <button
                className="boton-icono"
                aria-label="Marcar todas como leídas"
                title="Marcar todas como leídas"
                onClick={() => leer()}
              >
                <SquareCheck size={20} strokeWidth={1.8} />
              </button>
            )
          }
        />
        <div
          className="mx-5 mb-4 inline-flex rounded-xl border border-line bg-surface p-[3px]"
          role="tablist"
        >
          {[
            [false, "Todas"],
            [true, `Sin leer · ${sinLeer}`],
          ].map(([v, t]) => (
            <button
              key={String(v)}
              role="tab"
              aria-selected={soloSinLeer === v}
              onClick={() => setSoloSinLeer(v as boolean)}
              className={`min-h-11 rounded-[9px] sm:min-h-9 px-3.5 text-[13px] font-medium tabular-nums transition duration-150 ${
                soloSinLeer === v ? "bg-surface-3 text-text" : "text-muted"
              }`}
            >
              {t as string}
            </button>
          ))}
        </div>

        {!isLoading && visibles.length === 0 && (
          <Vacio
            icono={<BellOff size={22} strokeWidth={1.8} />}
            titulo={soloSinLeer ? "Estás al día" : "Sin notificaciones"}
            texto="Aquí verás recordatorios, tareas que te asignen y lo que compartan contigo."
          />
        )}

        {[...grupos.entries()].map(([dia, ns]) => (
          <section key={dia}>
            <div className="etiqueta-seccion px-5 pt-3.5 pb-1">{dia}</div>
            <ul>
              {ns.map((n) => {
                const t = TIPO[n.tipo] ?? TIPO.recordatorio;
                return (
                  <li key={n.id} className="border-t border-line first:border-t-0">
                    <button
                      className="relative flex w-full gap-3 px-5 py-3.5 text-left transition hover:bg-surface"
                      onClick={() => {
                        if (!n.leida) leer([n.id]);
                        onCerrar();
                        abrirUrlNotificacion(n.url);
                      }}
                    >
                      <span
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
                        style={{ background: t.fondo, color: t.color }}
                      >
                        {t.icono}
                      </span>
                      <span className="min-w-0 flex-1 pr-4 [overflow-wrap:anywhere]">
                        <span
                          className={`block text-sm leading-[1.45] ${n.leida ? "text-text-2" : "font-semibold text-text"}`}
                        >
                          {n.titulo}
                        </span>
                        {n.cuerpo && (
                          <span className="block text-sm leading-[1.45] text-text-2">
                            {n.cuerpo}
                          </span>
                        )}
                        <span className="mt-[3px] block text-xs text-muted tabular-nums">
                          {new Date(n.creado_en).toLocaleTimeString("es", {
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                          {dia === "Antes" &&
                            ", " +
                              new Date(n.creado_en).toLocaleDateString("es", {
                                day: "numeric",
                                month: "short",
                              })}
                          {" · "}
                          {t.nombre}
                        </span>
                      </span>
                      {!n.leida && (
                        <span
                          className="absolute top-[22px] right-5 h-2 w-2 rounded-full bg-accent"
                          aria-label="Sin leer"
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
