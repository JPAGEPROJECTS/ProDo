"use client";
// Espacio de recomendaciones: ideas y sugerencias para mejorar ProDo, visibles para todos.
import {
  borrarRecomendacion,
  crearRecomendacion,
  listarRecomendaciones,
  type Recomendacion,
} from "@prodo/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Lightbulb, Send, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { CabeceraPagina, Vacio } from "./ui";

const CLAVE = ["recomendaciones"] as const;

function hace(iso: string) {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short" });
}

export function Recomendaciones({ onCerrar }: { onCerrar: () => void }) {
  const { sesion } = useSesion();
  const uid = sesion?.user.id;
  const qc = useQueryClient();
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const {
    data = [],
    isLoading,
    error: errorCarga,
  } = useQuery({
    queryKey: CLAVE,
    queryFn: () => listarRecomendaciones(supabase()),
  });

  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onCerrar]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    setEnviando(true);
    setError(null);
    try {
      await crearRecomendacion(supabase(), texto);
      setTexto("");
      qc.invalidateQueries({ queryKey: CLAVE });
    } catch (err) {
      setError(navigator.onLine ? (err as Error).message : "Necesitas conexión para enviarla.");
    } finally {
      setEnviando(false);
    }
  }

  async function borrar(r: Recomendacion) {
    if (!confirm("¿Borrar tu recomendación?")) return;
    qc.setQueryData<Recomendacion[]>(CLAVE, (l) => l?.filter((x) => x.id !== r.id));
    try {
      await borrarRecomendacion(supabase(), r.id);
    } catch (err) {
      alert((err as Error).message);
    }
    qc.invalidateQueries({ queryKey: CLAVE });
  }

  return (
    <div
      className="animar-aparecer fixed inset-0 z-[60] overflow-y-auto bg-bg"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Recomendaciones"
    >
      <div className="mx-auto max-w-xl pb-10">
        <CabeceraPagina titulo="Recomendaciones" onAtras={onCerrar} />
        <p className="-mt-2 mb-4 px-5 text-sm text-text-2">
          ¿Qué le falta a ProDo o qué cambiarías? Todos los usuarios ven las ideas de los demás.
        </p>

        <form onSubmit={enviar} className="mx-4 mb-6 grid gap-2">
          <label htmlFor="nueva-recomendacion" className="sr-only">
            Tu recomendación
          </label>
          <textarea
            id="nueva-recomendacion"
            className="campo min-h-24 resize-y"
            placeholder="Por ejemplo: poder ordenar las tareas por fecha"
            value={texto}
            maxLength={1000}
            onChange={(e) => setTexto(e.target.value)}
          />
          {error && (
            <p className="rounded-xl bg-overdue-soft px-3 py-2 text-sm text-overdue" role="alert">
              {error}
            </p>
          )}
          <button className="boton-primario justify-self-end" disabled={enviando || !texto.trim()}>
            <Send size={18} strokeWidth={2} />
            {enviando ? "Enviando…" : "Enviar"}
          </button>
        </form>

        {isLoading && (
          <div className="mx-4 grid gap-2" aria-label="Cargando">
            {[0, 1, 2].map((i) => (
              <div key={i} className="tarjeta h-20 animate-pulse" />
            ))}
          </div>
        )}
        {errorCarga && (
          <p className="mx-4 rounded-xl bg-overdue-soft p-4 text-sm text-overdue">
            No pude cargar las recomendaciones: {(errorCarga as Error).message}
          </p>
        )}
        {!isLoading && !errorCarga && data.length === 0 && (
          <Vacio
            icono={<Lightbulb size={22} strokeWidth={1.8} />}
            titulo="Todavía no hay recomendaciones"
            texto="Escribe la primera idea arriba."
          />
        )}
        <ul className="mx-4 grid gap-2">
          {data.map((r) => (
            <li key={r.id} className="tarjeta flex gap-3 py-3 pr-1.5 pl-3.5">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] leading-snug break-words whitespace-pre-wrap">
                  {r.texto}
                </p>
                <p className="mt-1.5 text-xs break-words text-muted tabular-nums">
                  {r.usuario_id === uid
                    ? "Tú"
                    : r.perfiles?.usuario
                      ? `@${r.perfiles.usuario}`
                      : (r.perfiles?.nombre ?? "Alguien")}
                  {" · "}
                  {hace(r.creado_en)}
                </p>
              </div>
              {r.usuario_id === uid && (
                <button
                  className="boton-icono self-start hover:!text-danger"
                  aria-label="Borrar mi recomendación"
                  onClick={() => borrar(r)}
                >
                  <Trash2 size={18} strokeWidth={1.8} />
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
