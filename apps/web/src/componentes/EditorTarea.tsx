"use client";
import { perfilesPorId, type Color } from "@prodo/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  ChevronLeft,
  BookmarkPlus,
  Hash,
  Pin,
  Repeat,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Timer,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { tc } from "@/lib/colores";
import {
  claves,
  useAccion,
  useAlternarMiDia,
  useEtiquetas,
  useGrupos,
  useMiDia,
  useTarea,
  useTiempoRealTarea,
  type TareaDetalle,
} from "@/lib/datos";
import { abrirEnfoque, useEstadoEnfoque } from "@/lib/enfoque";
import { NOMBRE_REPETICION, REPETICIONES, textoRepeticion } from "@/lib/repeticion";
import { navegar } from "@/lib/ruta";
import { supabase } from "@/lib/supabase";
import { BotonCompartida, CompletadaPor } from "./BarraCompartida";
import { BotonCalendario, MenuMas } from "./BotonCalendario";
import { DialogoCompartir } from "./DialogoCompartir";
import { RecordatoriosTarea } from "./RecordatoriosTarea";
import { EditorBloques } from "./EditorBloques";
import { OpcionesListas } from "./OpcionesListas";
import { SelectorColor } from "./SelectorColor";
import { Casilla } from "./ui";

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
  const [nombrePlantilla, setNombrePlantilla] = useState<string | null>(null);
  const [avisoPlantilla, setAvisoPlantilla] = useState<string | null>(null);
  const miDia = useMiDia();
  const alternarMiDia = useAlternarMiDia();
  const enfoque = useEstadoEnfoque();
  const enfoqueAqui = enfoque?.tareaId === id;

  useEffect(() => {
    if (tarea) setTitulo(tarea.titulo);
  }, [tarea?.titulo]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: asignado } = useQuery({
    queryKey: ["perfil", tarea?.asignado_a],
    enabled: Boolean(tarea?.asignado_a),
    queryFn: async () => (await perfilesPorId(supabase(), [tarea!.asignado_a!]))[0] ?? null,
  });

  if (isLoading)
    return (
      <div className="p-6" aria-label="Cargando">
        <div className="mt-14 h-7 w-2/3 animate-pulse rounded-lg bg-surface-3" />
        <div className="mt-4 h-5 w-1/3 animate-pulse rounded-lg bg-surface-2" />
      </div>
    );
  if (error || !tarea) {
    return (
      <div className="p-6">
        <button className="boton-suave mb-4" onClick={() => navegar({ tarea: null })}>
          <ChevronLeft size={18} /> Volver
        </button>
        <p className="text-sm text-danger">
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

  const seccion = "etiqueta-seccion mb-2";
  return (
    // @container: el editor puede ser un panel lateral, así que manda su ancho y no el de la ventana
    <div className="@container flex flex-col" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="sticky top-0 z-20 flex h-[58px] shrink-0 items-center gap-1 bg-bg/90 px-3 pt-1.5 backdrop-blur @[24rem]:px-4">
        <button
          className="boton-icono bg-surface-2"
          aria-label="Volver"
          onClick={() => navegar({ tarea: null })}
        >
          <ChevronLeft size={20} strokeWidth={1.8} />
        </button>
        <div className="flex-1" />
        {!soloLectura && (
          <button
            className={`boton-icono !hidden @[24rem]:!inline-grid ${tarea.fijada ? "bg-accent-soft text-accent-text" : ""}`}
            aria-label={tarea.fijada ? "Desfijar" : "Fijar arriba de la lista"}
            aria-pressed={tarea.fijada}
            title={tarea.fijada ? "Desfijar" : "Fijar arriba de la lista"}
            onClick={() => cambiar("editar_tarea", { id, fijada: !tarea.fijada }, { fijada: !tarea.fijada })}
          >
            <Pin size={20} strokeWidth={1.8} />
          </button>
        )}
        {!tarea.completada && (
          <button
            className={`boton-icono ${miDia.ids.has(id) ? "bg-accent-soft text-accent-text" : ""}`}
            aria-label={miDia.ids.has(id) ? "Quitar de Mi día" : "Agregar a Mi día"}
            aria-pressed={miDia.ids.has(id)}
            title={miDia.ids.has(id) ? "Quitar de Mi día" : "Agregar a Mi día"}
            onClick={() => alternarMiDia(id, !miDia.ids.has(id))}
          >
            <Sun size={20} strokeWidth={1.8} />
          </button>
        )}
        {!tarea.completada && (
          <button
            className={`boton-icono !hidden @[24rem]:!inline-grid ${enfoqueAqui ? "bg-accent-soft text-accent-text" : ""}`}
            aria-label={enfoqueAqui ? "Abrir modo enfoque en curso" : "Modo enfoque"}
            title="Modo enfoque (Pomodoro)"
            onClick={() => abrirEnfoque(id, tarea.titulo)}
          >
            <Timer size={20} strokeWidth={1.8} />
          </button>
        )}
        <div className="hidden @[24rem]:block">
          <BotonCalendario tarea={tarea} />
        </div>
        <BotonCompartida tarea={tarea} onGestionar={esDueno ? () => setCompartir(true) : undefined} />
        <button
          className={`boton-icono ${detalles ? "bg-surface-2 text-text" : ""}`}
          aria-label="Detalles"
          aria-expanded={detalles}
          title="Detalles"
          onClick={() => setDetalles(!detalles)}
        >
          <SlidersHorizontal size={20} strokeWidth={1.8} />
        </button>
        {/* Panel angosto: fijar, enfoque y calendario pasan a "Más acciones" */}
        <div className="@[24rem]:hidden">
          <MenuMas
            tarea={tarea}
            fijar={
              soloLectura
                ? undefined
                : () => cambiar("editar_tarea", { id, fijada: !tarea.fijada }, { fijada: !tarea.fijada })
            }
            enfocar={tarea.completada ? undefined : () => abrirEnfoque(id, tarea.titulo)}
          />
        </div>
      </div>

      <div className="px-4 pt-3 @[24rem]:px-5">
        <div className="flex items-start gap-3" style={tc(tarea.color)}>
          <div className="pt-[7px]">
            <Casilla
              tam="grande"
              marcada={tarea.completada}
              deshabilitada={soloLectura}
              etiqueta={tarea.completada ? "Marcar pendiente" : "Completar"}
              onCambio={() =>
                cambiar(
                  "completar_tarea",
                  { id, completada: !tarea.completada },
                  { completada: !tarea.completada },
                )
              }
            />
          </div>
          <textarea
            rows={1}
            aria-label="Título"
            className={`min-w-0 flex-1 resize-none bg-transparent [overflow-wrap:anywhere] text-[26px] leading-tight font-semibold tracking-[-0.02em] outline-none ${tarea.completada ? "text-muted line-through" : ""}`}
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

        <CompletadaPor tarea={tarea} />

        <div className="mt-3 ml-9 flex flex-wrap items-center gap-1.5">
          {tarea.creada_por_ia && (
            <span className="chip !bg-accent-soft !text-accent-text">
              <Sparkles size={13} strokeWidth={2} /> Creada por IA
            </span>
          )}
          {soloLectura && <span className="chip">Solo lectura</span>}
          {tarea.fecha_limite && (
            <span
              className={`chip ${!tarea.completada && new Date(tarea.fecha_limite) < new Date() ? "!bg-overdue-soft !text-overdue" : ""}`}
            >
              <CalendarDays size={14} strokeWidth={2} />
              {new Date(tarea.fecha_limite).toLocaleString("es", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </span>
          )}
          {textoRepeticion(tarea.repetir, tarea.repetir_cada) && (
            <span className="chip">
              <Repeat size={14} strokeWidth={2} />
              {textoRepeticion(tarea.repetir, tarea.repetir_cada)}
            </span>
          )}
          {asignado && (
            <span className="chip">
              <User size={14} strokeWidth={2} /> {asignado.nombre ?? asignado.correo}
            </span>
          )}
          {tarea.etiquetas.map((e) => (
            <span key={e.id} className="chip !py-0 !pr-0">
              <Hash size={13} strokeWidth={2} />
              {e.nombre}
              <button
                className="grid h-6 w-7 place-items-center text-muted hover:text-text"
                aria-label={`Quitar etiqueta ${e.nombre}`}
                onClick={() => cambiar("quitar_etiqueta", { tarea_id: id, etiqueta: e.id })}
              >
                <X size={12} strokeWidth={2} />
              </button>
            </span>
          ))}
        </div>

        {detalles && (
          <div className="tarjeta animar-aparecer mt-4 grid grid-cols-1 gap-[18px] p-4 text-sm">
            {!soloLectura && (
              <>
                <div>
                  <div className={seccion}>Color</div>
                  <SelectorColor
                    valor={tarea.color as Color}
                    onCambio={(c) => cambiar("editar_tarea", { id, color: c }, { color: c })}
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 @[34rem]:grid-cols-2">
                  <label className="grid min-w-0 grid-cols-1 gap-1">
                    <span className={seccion}>Fecha límite</span>
                    <input
                      type="datetime-local"
                      className="campo !px-2.5"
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
                  <label className="grid min-w-0 grid-cols-1 gap-1">
                    <span className={seccion}>Aviso para todos</span>
                    <input
                      type="datetime-local"
                      className="campo !px-2.5"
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
                  </label>
                </div>
                <p className="-mt-3 text-xs text-muted">
                  Le llega a todos los que ven la tarea. Si no lo eliges, se pone solo antes de la fecha
                  límite (Ajustes → Recordatorios).
                </p>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                  <label className="grid min-w-0 grid-cols-1 gap-1">
                    <span className={seccion}>Repetir</span>
                    <select
                      className="campo"
                      value={tarea.repetir ?? ""}
                      onChange={(e) => {
                        const repetir = e.target.value || null;
                        const cambios: Record<string, unknown> = { id, repetir };
                        // Repetir necesita fecha: sin fecha, hoy a las 23:59
                        if (repetir && !tarea.fecha_limite) {
                          const d = new Date();
                          d.setHours(23, 59, 0, 0);
                          cambios.fecha_limite = d.toISOString();
                        }
                        cambiar("editar_tarea", cambios, { repetir });
                      }}
                    >
                      <option value="">No se repite</option>
                      {REPETICIONES.map((r) => (
                        <option key={r} value={r}>
                          {NOMBRE_REPETICION[r]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {tarea.repetir && tarea.repetir !== "laborables" && (
                    <label className="grid min-w-0 grid-cols-1 gap-1">
                      <span className={seccion}>Cada</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={365}
                        className="campo w-20 text-center tabular-nums"
                        value={tarea.repetir_cada}
                        onChange={(e) => {
                          const n = Math.min(365, Math.max(1, Number(e.target.value) || 1));
                          cambiar("editar_tarea", { id, repetir_cada: n }, { repetir_cada: n });
                        }}
                      />
                    </label>
                  )}
                </div>
                {tarea.repetir && (
                  <p className="-mt-3 text-xs text-muted">
                    Al completarla se crea sola la siguiente con la próxima fecha límite.
                  </p>
                )}
                <RecordatoriosTarea tareaId={id} titulo={tarea.titulo} fechaLimite={tarea.fecha_limite} />
                <label className="grid min-w-0 grid-cols-1 gap-1">
                  <span className={seccion}>Lista</span>
                  <select
                    className="campo"
                    value={tarea.grupo_id ?? ""}
                    onChange={(e) =>
                      cambiar("mover_tarea", { id, grupo_id: e.target.value || null })
                    }
                  >
                    <OpcionesListas grupos={grupos} />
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
                  <span className={seccion}>Asignar a</span>
                  <div className="flex gap-2">
                    <input
                      className="campo min-w-0"
                      type="text"
                      inputMode="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      placeholder={asignado ? asignado.correo : "correo o @usuario de alguien con acceso"}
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
              <span className={seccion}>Etiquetas (personales)</span>
              <input
                className="campo"
                placeholder="Escribe una etiqueta y pulsa Enter"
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
            <div>
              {nombrePlantilla === null ? (
                <button
                  type="button"
                  className="boton-suave"
                  onClick={() => {
                    setAvisoPlantilla(null);
                    setNombrePlantilla(tarea.titulo);
                  }}
                >
                  <BookmarkPlus size={16} strokeWidth={2} /> Guardar como plantilla
                </button>
              ) : (
                <form
                  className="flex flex-wrap gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!nombrePlantilla.trim()) return;
                    try {
                      await accion("guardar_plantilla", { tarea_id: id, nombre: nombrePlantilla.trim() });
                      qc.invalidateQueries({ queryKey: claves.plantillas });
                      setAvisoPlantilla(`Plantilla "${nombrePlantilla.trim()}" guardada. Úsala al crear una tarea.`);
                      setNombrePlantilla(null);
                    } catch (err) {
                      setAvisoPlantilla((err as Error).message);
                    }
                  }}
                >
                  <input
                    className="campo min-w-0 flex-[1_1_100%] @[28rem]:flex-1"
                    aria-label="Nombre de la plantilla"
                    placeholder="Nombre de la plantilla"
                    maxLength={80}
                    autoFocus
                    value={nombrePlantilla}
                    onChange={(e) => setNombrePlantilla(e.target.value)}
                  />
                  <button className="boton-primario">Guardar</button>
                  <button type="button" className="boton-suave" onClick={() => setNombrePlantilla(null)}>
                    Cancelar
                  </button>
                </form>
              )}
              {avisoPlantilla && <p className="mt-2 text-xs text-muted">{avisoPlantilla}</p>}
            </div>
            {!soloLectura && (
              <button
                className="boton-peligro justify-self-start"
                onClick={async () => {
                  if (!confirm(`¿Borrar la tarea "${tarea.titulo}"? No se puede deshacer.`)) return;
                  await cambiar("borrar_tarea", { id });
                  navegar({ tarea: null });
                }}
              >
                <Trash2 size={16} strokeWidth={2} /> Borrar tarea
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mt-4 px-2">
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
