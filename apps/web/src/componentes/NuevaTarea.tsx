"use client";
import type { BloqueNuevo, Color } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Clock, LayoutTemplate, Plus, Sparkles, Sun, Sunrise, X } from "lucide-react";
import { useState } from "react";
import { COLOR, tc } from "@/lib/colores";
import { useAccion, useGrupos, usePlantillas } from "@/lib/datos";
import { navegar } from "@/lib/ruta";
import { Modal } from "./Modal";
import { SelectorColor } from "./SelectorColor";
import { Casilla } from "./ui";

const p2 = (n: number) => String(n).padStart(2, "0");
const aFecha = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
function enDias(n: number) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return aFecha(d);
}

const opcion =
  "relative inline-flex h-[34px] items-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-medium transition duration-150";
const opcionOff = "border-line-2 bg-surface-2 text-text-2 hover:bg-surface-3";
const opcionOn = "border-accent-line bg-accent-soft text-accent-text";

export function NuevaTarea({
  tituloInicial,
  grupoInicial,
  conFechaHoy,
  onCerrar,
}: {
  tituloInicial: string;
  grupoInicial: string | null;
  conFechaHoy: boolean;
  onCerrar: (creada: boolean) => void;
}) {
  const accion = useAccion();
  const qc = useQueryClient();
  const { data: grupos = [] } = useGrupos();
  const [titulo, setTitulo] = useState(tituloInicial);
  const [notas, setNotas] = useState("");
  const [fecha, setFecha] = useState(conFechaHoy ? enDias(0) : "");
  const [hora, setHora] = useState("");
  const [grupoId, setGrupoId] = useState(grupoInicial ?? "");
  const [color, setColor] = useState<Color>("ninguno");
  const [pasos, setPasos] = useState<string[]>([]);
  const [paso, setPaso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: plantillas = [] } = usePlantillas();
  const [plantillaId, setPlantillaId] = useState<string | null>(null);
  const plantilla = plantillas.find((p) => p.id === plantillaId);
  const bloquesPlantilla = (Array.isArray(plantilla?.bloques) ? plantilla.bloques : []) as BloqueNuevo[];
  const grupo = grupos.find((g) => g.id === grupoId);
  const hoy = enDias(0);
  const manana = enDias(1);
  const otraFecha = fecha && fecha !== hoy && fecha !== manana;

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (!titulo.trim() || ocupado) return;
    setOcupado(true);
    setError(null);
    const todos = paso.trim() ? [...pasos, paso.trim()] : pasos;
    const bloques = [
      ...bloquesPlantilla.map(({ id: _id, ...b }) => b),
      ...(notas.trim() ? [{ tipo: "texto" as const, contenido: notas.trim() }] : []),
      ...todos.map((contenido) => ({ tipo: "checkbox" as const, contenido })),
    ];
    try {
      await accion("crear_tarea", {
        titulo: titulo.trim(),
        ...(grupoId ? { grupo_id: grupoId } : {}),
        ...(color !== "ninguno" ? { color } : {}),
        ...(fecha
          ? { fecha_limite: new Date(`${fecha}T${hora || "23:59"}:00`).toISOString() }
          : {}),
        ...(bloques.length ? { bloques } : {}),
      });
      qc.invalidateQueries({ queryKey: ["tareas"] });
      onCerrar(true);
    } catch (err) {
      setError((err as Error).message);
      setOcupado(false);
    }
  }

  function agregarPaso() {
    if (!paso.trim()) return;
    setPasos([...pasos, paso.trim()]);
    setPaso("");
  }

  return (
    <Modal titulo="Nueva tarea" onCerrar={() => onCerrar(false)} sinCabecera>
      <form onSubmit={crear}>
        <div className="flex items-center gap-3" style={tc(color)}>
          <Casilla marcada={false} tam="grande" deshabilitada etiqueta="Nueva tarea" />
          <input
            autoFocus
            required
            className="min-w-0 flex-1 bg-transparent text-[21px] font-semibold tracking-[-0.015em] text-text caret-[var(--accent)] outline-none placeholder:text-muted"
            placeholder="¿Qué hay que hacer?"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            aria-label="Título"
          />
        </div>
        <textarea
          rows={1}
          className="mt-2.5 mb-4 ml-9 w-[calc(100%-36px)] resize-none bg-transparent text-[15px] text-text-2 outline-none placeholder:text-muted"
          placeholder="Añadir notas…"
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          aria-label="Notas"
        />

        {plantillas.length > 0 && (
          <div className="mb-3 flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label="Plantillas">
            {plantillas.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={plantillaId === p.id}
                className={`${opcion} shrink-0 ${plantillaId === p.id ? opcionOn : opcionOff}`}
                onClick={() => {
                  if (plantillaId === p.id) return setPlantillaId(null);
                  setPlantillaId(p.id);
                  if (!titulo.trim()) setTitulo(p.titulo || p.nombre);
                  setColor(p.color as Color);
                }}
              >
                <LayoutTemplate size={14} strokeWidth={2} />
                {p.nombre}
              </button>
            ))}
          </div>
        )}
        {plantilla && (
          <p className="-mt-1 mb-3 text-xs text-muted">
            Se añadirán {bloquesPlantilla.length} bloques de la plantilla “{plantilla.nombre}”.
          </p>
        )}

        <div className="mb-[18px] flex flex-wrap gap-2">
          <button
            type="button"
            className={`${opcion} ${fecha === hoy ? opcionOn : opcionOff}`}
            onClick={() => setFecha(fecha === hoy ? "" : hoy)}
            aria-pressed={fecha === hoy}
          >
            <Sun size={14} strokeWidth={2} />
            Hoy
          </button>
          <button
            type="button"
            className={`${opcion} ${fecha === manana ? opcionOn : opcionOff}`}
            onClick={() => setFecha(fecha === manana ? "" : manana)}
            aria-pressed={fecha === manana}
          >
            <Sunrise size={14} strokeWidth={2} />
            Mañana
          </button>
          <label className={`${opcion} ${otraFecha ? opcionOn : opcionOff} cursor-pointer`}>
            <CalendarDays size={14} strokeWidth={2} />
            {otraFecha
              ? new Date(`${fecha}T12:00`).toLocaleDateString("es", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                })
              : "Fecha"}
            <input
              type="date"
              className="absolute inset-0 cursor-pointer opacity-0"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              aria-label="Elegir fecha"
            />
          </label>
          {fecha && (
            <label className={`${opcion} ${hora ? opcionOn : opcionOff} cursor-pointer`}>
              <Clock size={14} strokeWidth={2} />
              {hora
                ? new Date(`2000-01-01T${hora}`).toLocaleTimeString("es", {
                    hour: "numeric",
                    minute: "2-digit",
                  })
                : "Hora"}
              <input
                type="time"
                className="absolute inset-0 cursor-pointer opacity-0"
                value={hora}
                onChange={(e) => setHora(e.target.value)}
                aria-label="Elegir hora"
              />
            </label>
          )}
          <label className={`${opcion} ${opcionOff} cursor-pointer`}>
            <span
              className="h-2.5 w-2.5 rounded-[3px]"
              style={{
                background:
                  grupo && grupo.color !== "ninguno" ? COLOR[grupo.color].css : "var(--muted)",
              }}
            />
            {grupo ? grupo.nombre : "Sin grupo"}
            <select
              className="absolute inset-0 cursor-pointer opacity-0"
              value={grupoId}
              onChange={(e) => setGrupoId(e.target.value)}
              aria-label="Grupo"
            >
              <option value="">Sin grupo</option>
              {grupos.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nombre}
                </option>
              ))}
            </select>
          </label>
        </div>
        {fecha && (
          <p className="-mt-2.5 mb-[18px] text-xs text-muted">
            Te recordaré 1 hora antes{hora ? "" : " (vence al final del día)"}.
          </p>
        )}

        <div className="etiqueta-seccion mb-2.5">Color</div>
        <div className="mb-5">
          <SelectorColor valor={color} onCambio={setColor} />
        </div>

        <div className="etiqueta-seccion mb-2.5">Checklist</div>
        <div className="tarjeta mb-[18px] px-3 py-1.5">
          {pasos.map((p, i) => (
            <div
              key={i}
              className="flex min-h-[38px] items-center gap-2.5 border-b border-line text-sm text-text-2"
            >
              <span className="h-4 w-4 shrink-0 rounded-[5px] border-[1.5px] border-line-2" />
              <span className="min-w-0 flex-1 truncate">{p}</span>
              <button
                type="button"
                className="-mr-2 grid h-9 w-9 place-items-center text-muted hover:text-text"
                aria-label={`Quitar ${p}`}
                onClick={() => setPasos(pasos.filter((_, j) => j !== i))}
              >
                <X size={14} strokeWidth={2} />
              </button>
            </div>
          ))}
          <div className="flex min-h-[38px] items-center gap-2.5 text-sm">
            <Plus size={14} strokeWidth={2} className="shrink-0 text-muted" />
            <input
              className="min-w-0 flex-1 bg-transparent text-base text-text outline-none placeholder:text-muted"
              placeholder="Añadir elemento"
              value={paso}
              onChange={(e) => setPaso(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  agregarPaso();
                }
              }}
              enterKeyHint="next"
              aria-label="Nuevo elemento del checklist"
            />
          </div>
        </div>

        {error && <p className="mb-3 text-sm text-danger">{error}</p>}
        <div className="flex gap-2.5">
          <button
            type="button"
            className="boton-suave h-[50px] w-[50px] !px-0"
            aria-label="Pedírsela al asistente"
            title="Pedírsela al asistente"
            onClick={() => {
              onCerrar(false);
              navegar({ chat: true });
            }}
          >
            <Sparkles size={20} strokeWidth={1.8} />
          </button>
          <button className="boton-primario h-[50px] flex-1" disabled={ocupado || !titulo.trim()}>
            {ocupado ? "Creando…" : "Crear tarea"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
