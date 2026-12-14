"use client";
import { perfilesPorId, type Color } from "@prodo/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { COLOR } from "@/lib/colores";
import {
  claves,
  useAccion,
  useEtiquetas,
  useGrupos,
  useTarea,
  useTiempoRealTarea,
  type TareaDetalle,
} from "@/lib/datos";
import { navegar } from "@/lib/ruta";
import { supabase } from "@/lib/supabase";
import { DialogoCompartir } from "./DialogoCompartir";
import { EditorBloques } from "./EditorBloques";
import { SelectorColor } from "./SelectorColor";

/** ISO → valor para <input type="datetime-local"> en hora local. */
function aLocal(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function EditorTarea({ id }: { id: string }) {
  const { data: tarea, isLoading, error } = useTarea(id);
  useTiempoRealTarea(id);
  const accion = useAccion();
  const qc = useQueryClient();
  const { data: grupos = [] } = useGrupos();
  const { data: etiquetas = [] } = useEtiquetas();
  const [titulo, setTitulo] = useState("");
  const [compartir, setCompartir] = useState(false);
  const [detalles, setDetalles] = useState(false);
  const [nuevaEtiqueta, setNuevaEtiqueta] = useState("");
  const [correoAsignar, setCorreoAsignar] = useState("");

  useEffect(() => {
    if (tarea) setTitulo(tarea.titulo);
  }, [tarea?.titulo]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: asignado } = useQuery({
    queryKey: ["perfil", tarea?.asignado_a],
    enabled: Boolean(tarea?.asignado_a),
    queryFn: async () => (await perfilesPorId(supabase(), [tarea!.asignado_a!]))[0] ?? null,
  });

  if (isLoading) return <p className="p-6 text-sm text-zinc-500">Cargando…</p>;
  if (error || !tarea) {
    return (
      <div className="p-6">
        <button className="boton-suave mb-4" onClick={() => navegar({ tarea: null })}>
          ← Volver
        </button>
        <p className="text-sm text-red-600">
          {(error as Error)?.message ?? "No encontré esta tarea."}
        </p>
      </div>
    );
  }

  const soloLectura = tarea.rol === "lector";
  const esDueno = tarea.rol === "dueno";

  async function cambiar(
    nombre: string,
    args: Record<string, unknown>,
    optimista?: Partial<TareaDetalle>,
  ) {
    if (optimista)
      qc.setQueryData<TareaDetalle>(claves.tarea(id), (p) => (p ? { ...p, ...optimista } : p));
    try {
      await accion(nombre, args);
    } catch (e) {
      alert((e as Error).message);
    }
    qc.invalidateQueries({ queryKey: claves.tarea(id) });
    qc.invalidateQueries({ queryKey: ["tareas"] });
  }

  return (
    <div className="flex flex-col" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="sticky top-0 z-10 flex items-center gap-1 border-b border-zinc-200 bg-white/90 px-2 py-1 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
        <button
          className="boton-icono"
          aria-label="Cerrar"
          onClick={() => navegar({ tarea: null })}
        >
          ←
        </button>
        <div className="flex-1 truncate text-sm text-zinc-500">
          {tarea.creada_por_ia && (
            <span className="mr-2 rounded bg-indigo-100 px-1.5 py-0.5 text-xs text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
              ✨ Creada por IA
            </span>
          )}
          {soloLectura && (
            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">
              Solo lectura
            </span>
          )}
        </div>
        {esDueno && (
          <button
            className="boton-icono"
            aria-label="Compartir"
            title="Compartir"
            onClick={() => setCompartir(true)}
          >
            👥
          </button>
        )}
        <button
          className="boton-icono"
          aria-label="Detalles"
          title="Detalles"
          onClick={() => setDetalles(!detalles)}
        >
          ⚙️
        </button>
      </div>

      <div className="px-3 pt-3">
        <div className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-2 h-6 w-6 accent-indigo-600"
            checked={tarea.completada}
            disabled={soloLectura}
            onChange={(e) =>
              cambiar(
                "completar_tarea",
                { id, completada: e.target.checked },
                { completada: e.target.checked },
              )
            }
            aria-label="Completada"
          />
          <textarea
            rows={1}
            className={`flex-1 resize-none bg-transparent text-2xl font-bold outline-none ${tarea.completada ? "line-through opacity-60" : ""} ${COLOR[tarea.color].texto}`}
            value={titulo}
            readOnly={soloLectura}
            onChange={(e) => setTitulo(e.target.value.replace(/\n/g, ""))}
            onBlur={() =>
              titulo.trim() &&
              titulo !== tarea.titulo &&
              cambiar("editar_tarea", { id, titulo: titulo.trim() })
            }
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())}
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          {tarea.fecha_limite && (
            <span>
              📅{" "}
              {new Date(tarea.fecha_limite).toLocaleString("es", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </span>
          )}
          {asignado && <span>👤 {asignado.nombre ?? asignado.correo}</span>}
          {tarea.etiquetas.map((e) => (
            <span
              key={e.id}
              className={`rounded-full bg-zinc-100 px-2 py-0.5 text-xs dark:bg-zinc-800 ${COLOR[e.color].texto}`}
            >
              #{e.nombre}
              <button
                className="ml-1 text-zinc-400"
                aria-label="Quitar etiqueta"
                onClick={() => cambiar("quitar_etiqueta", { tarea_id: id, etiqueta: e.id })}
              >
                ×
              </button>
            </span>
          ))}
        </div>

        {detalles && (
          <div className="mt-3 grid gap-3 rounded-xl border border-zinc-200 p-3 text-sm dark:border-zinc-800">
            {!soloLectura && (
              <>
                <div>
                  <div className="mb-1 font-medium">Color</div>
                  <SelectorColor
                    valor={tarea.color as Color}
                    onCambio={(c) => cambiar("editar_tarea", { id, color: c }, { color: c })}
                  />
                </div>
                <label className="grid gap-1">
                  <span className="font-medium">Fecha límite</span>
                  <input
                    type="datetime-local"
                    className="campo"
                    value={aLocal(tarea.fecha_limite)}
                    onChange={(e) =>
                      cambiar("editar_tarea", {
                        id,
                        fecha_limite: e.target.value
                          ? new Date(e.target.value).toISOString()
                          : null,
                      })
                    }
                  />
                </label>
                <label className="grid gap-1">
                  <span className="font-medium">Recordatorio</span>
                  <input
                    type="datetime-local"
                    className="campo"
                    value={aLocal(tarea.recordatorio)}
                    onChange={(e) =>
                      cambiar("editar_tarea", {
                        id,
                        recordatorio: e.target.value
                          ? new Date(e.target.value).toISOString()
                          : null,
                      })
                    }
                  />
                  <span className="text-xs text-zinc-500">
                    Por defecto, 1 hora antes de la fecha límite.
                  </span>
                </label>
                <label className="grid gap-1">
                  <span className="font-medium">Grupo</span>
                  <select
                    className="campo"
                    value={tarea.grupo_id ?? ""}
                    onChange={(e) =>
                      cambiar("mover_tarea", { id, grupo_id: e.target.value || null })
                    }
                  >
                    <option value="">Sin grupo</option>
                    {grupos.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.icono ?? ""} {g.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                <form
                  className="grid gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (correoAsignar.trim())
                      cambiar("asignar_tarea", { tarea_id: id, usuario: correoAsignar.trim() });
                    setCorreoAsignar("");
                  }}
                >
                  <span className="font-medium">Asignar a</span>
                  <div className="flex gap-2">
                    <input
                      className="campo"
                      type="email"
                      placeholder={asignado ? asignado.correo : "correo de alguien con acceso"}
                      value={correoAsignar}
                      onChange={(e) => setCorreoAsignar(e.target.value)}
                    />
                    {tarea.asignado_a && (
                      <button
                        type="button"
                        className="boton-suave"
                        onClick={() => cambiar("asignar_tarea", { tarea_id: id, usuario: null })}
                      >
                        Quitar
                      </button>
                    )}
                  </div>
                </form>
              </>
            )}
            <form
              className="grid gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                if (nuevaEtiqueta.trim())
                  cambiar("etiquetar_tarea", { tarea_id: id, etiqueta: nuevaEtiqueta.trim() });
                setNuevaEtiqueta("");
                qc.invalidateQueries({ queryKey: claves.etiquetas });
              }}
            >
              <span className="font-medium">Etiquetas (personales)</span>
              <input
                className="campo"
                placeholder="#etiqueta y Enter"
                list="mis-etiquetas"
                value={nuevaEtiqueta}
                onChange={(e) => setNuevaEtiqueta(e.target.value)}
              />
              <datalist id="mis-etiquetas">
                {etiquetas.map((e) => (
                  <option key={e.id} value={e.nombre} />
                ))}
              </datalist>
            </form>
            {!soloLectura && (
              <button
                className="boton-suave justify-self-start text-red-600!"
                onClick={async () => {
                  if (!confirm(`¿Borrar la tarea "${tarea.titulo}"? No se puede deshacer.`)) return;
                  await cambiar("borrar_tarea", { id });
                  navegar({ tarea: null });
                }}
              >
                🗑️ Borrar tarea
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 px-1">
        <EditorBloques tarea={tarea} soloLectura={soloLectura} />
      </div>

      {compartir && (
        <DialogoCompartir
          destino={{ tarea_id: id }}
          nombre={tarea.titulo}
          onCerrar={() => setCompartir(false)}
        />
      )}
    </div>
  );
}
