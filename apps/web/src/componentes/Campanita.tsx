"use client";
import { marcarLeidas } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { claves, useNotificaciones } from "@/lib/datos";
import { abrirUrlNotificacion } from "@/lib/ruta";
import { supabase } from "@/lib/supabase";

const ICONO: Record<string, string> = { compartido: "👥", recordatorio: "⏰", asignada: "👤" };

export function Campanita() {
  const { data: lista = [] } = useNotificaciones();
  const qc = useQueryClient();
  const [abierta, setAbierta] = useState(false);
  const sinLeer = lista.filter((n) => !n.leida).length;

  async function leer(ids?: string[]) {
    await marcarLeidas(supabase(), ids).catch(() => null);
    qc.invalidateQueries({ queryKey: claves.notificaciones });
  }

  return (
    <div className="relative">
      <button
        className="boton-icono relative"
        aria-label={`Notificaciones (${sinLeer} sin leer)`}
        onClick={() => setAbierta(!abierta)}
      >
        🔔
        {sinLeer > 0 && (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {sinLeer > 9 ? "9+" : sinLeer}
          </span>
        )}
      </button>
      {abierta && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setAbierta(false)} />
          <div className="fixed inset-x-2 top-14 z-50 max-h-[70dvh] overflow-y-auto rounded-xl border border-zinc-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:top-11 sm:right-0 sm:w-96 dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
              <span className="font-semibold">Notificaciones</span>
              {sinLeer > 0 && (
                <button className="text-xs text-indigo-600" onClick={() => leer()}>
                  Marcar todas como leídas
                </button>
              )}
            </div>
            {lista.length === 0 && (
              <p className="p-4 text-center text-sm text-zinc-500">No tienes notificaciones.</p>
            )}
            <ul>
              {lista.map((n) => (
                <li key={n.id}>
                  <button
                    className={`flex w-full gap-3 px-3 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800 ${n.leida ? "opacity-60" : ""}`}
                    onClick={() => {
                      if (!n.leida) leer([n.id]);
                      setAbierta(false);
                      abrirUrlNotificacion(n.url);
                    }}
                  >
                    <span>{ICONO[n.tipo] ?? "🔔"}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{n.titulo}</span>
                      {n.cuerpo && <span className="block text-xs text-zinc-500">{n.cuerpo}</span>}
                      <span className="block text-xs text-zinc-400">
                        {new Date(n.creado_en).toLocaleString("es")}
                      </span>
                    </span>
                    {!n.leida && (
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-600" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
