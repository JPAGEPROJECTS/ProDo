"use client";
// Editor de bloques estilo Notion. Cada cambio se guarda por bloque (nunca se reescribe la tarea entera).
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  COLORES,
  nuevoId,
  TIPOS_BLOQUE,
  type Bloque,
  type Color,
  type TipoBloque,
} from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import {
  GripVertical,
  Heading,
  ListChecks,
  Minus,
  Pilcrow,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { COLOR, fondoSuave } from "@/lib/colores";
import { Casilla } from "./ui";
import { claves, useAccion, type TareaDetalle } from "@/lib/datos";

const NOMBRE_TIPO: Record<TipoBloque, { nombre: string; Icono: LucideIcon }> = {
  texto: { nombre: "Texto", Icono: Pilcrow },
  checkbox: { nombre: "Casilla", Icono: ListChecks },
  titulo: { nombre: "Título", Icono: Heading },
  separador: { nombre: "Separador", Icono: Minus },
};

export function EditorBloques({
  tarea,
  soloLectura,
}: {
  tarea: TareaDetalle;
  soloLectura: boolean;
}) {
  const accion = useAccion();
  const qc = useQueryClient();
  const clave = claves.tarea(tarea.id);
  const bloques = tarea.bloques;
  const [enfocar, setEnfocar] = useState<{ id: string; alFinal?: boolean } | null>(null);
  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
  );

  function cambiarCache(f: (b: Bloque[]) => Bloque[]) {
    qc.setQueryData<TareaDetalle>(clave, (prev) =>
      prev ? { ...prev, bloques: f(prev.bloques) } : prev,
    );
  }

  async function guardar(nombre: string, args: unknown) {
    try {
      await accion(nombre, args);
    } catch (e) {
      alert((e as Error).message);
      qc.invalidateQueries({ queryKey: clave });
    }
  }

  function editar(id: string, cambios: Partial<Bloque>, persistir = true) {
    cambiarCache((l) => l.map((b) => (b.id === id ? { ...b, ...cambios } : b)));
    if (persistir) guardar("editar_bloque", { id, ...cambios });
  }

  function agregarDespues(despuesDe: string | null, tipo: TipoBloque, nivel = 0) {
    const id = nuevoId();
    const i = despuesDe ? bloques.findIndex((b) => b.id === despuesDe) + 1 : bloques.length;
    const nuevo: Bloque = {
      id,
      tarea_id: tarea.id,
      tipo,
      contenido: "",
      marcado: false,
      color: "ninguno",
      nivel,
      posicion: i,
      creado_en: new Date().toISOString(),
    };
    cambiarCache((l) => {
      const copia = [...l];
      copia.splice(i, 0, nuevo);
      return copia.map((b, pos) => ({ ...b, posicion: pos }));
    });
    setEnfocar({ id });
    guardar("agregar_bloques", {
      tarea_id: tarea.id,
      bloques: [{ id, tipo, nivel }],
      ...(despuesDe ? { despues_de: despuesDe } : {}),
    });
  }

  function borrar(id: string) {
    const i = bloques.findIndex((b) => b.id === id);
    const previo = bloques[i - 1];
    cambiarCache((l) => l.filter((b) => b.id !== id));
    if (previo) setEnfocar({ id: previo.id, alFinal: true });
    guardar("borrar_bloque", { id });
  }

  async function soltar(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const orden = arrayMove(
      bloques,
      bloques.findIndex((b) => b.id === e.active.id),
      bloques.findIndex((b) => b.id === e.over!.id),
    ).map((b, pos) => ({ ...b, posicion: pos }));
    cambiarCache(() => orden);
    guardar("reordenar_bloques", { tarea_id: tarea.id, ids: orden.map((b) => b.id) });
  }

  return (
    <div className="flex flex-col pb-24">
      <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={soltar}>
        <SortableContext
          items={bloques.map((b) => b.id)}
          strategy={verticalListSortingStrategy}
          disabled={soloLectura}
        >
          {bloques.map((b, i) => (
            <FilaBloque
              key={b.id}
              bloque={b}
              soloLectura={soloLectura}
              enfocar={enfocar?.id === b.id ? enfocar : null}
              onEnfocado={() => setEnfocar(null)}
              onEditar={(c, p) => editar(b.id, c, p)}
              onEnter={() =>
                agregarDespues(
                  b.id,
                  b.tipo === "checkbox" ? "checkbox" : "texto",
                  b.tipo === "separador" ? 0 : b.nivel,
                )
              }
              onBorrar={() => borrar(b.id)}
              onMoverFoco={(d) => {
                const otro = bloques[i + d];
                if (otro) setEnfocar({ id: otro.id, alFinal: d < 0 });
              }}
            />
          ))}
        </SortableContext>
      </DndContext>
      {!soloLectura && (
        <div className="mt-3 flex flex-wrap gap-2 px-3">
          {TIPOS_BLOQUE.map((t) => {
            const { nombre, Icono } = NOMBRE_TIPO[t];
            return (
              <button
                key={t}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-[10px] border border-line-2 bg-surface-2 px-3 text-[13px] font-medium text-text-2 transition hover:bg-surface-3"
                onClick={() => agregarDespues(bloques.at(-1)?.id ?? null, t)}
              >
                <Icono size={14} strokeWidth={2} /> {nombre}
              </button>
            );
          })}
        </div>
      )}
      {!soloLectura && bloques.length > 0 && (
        <p className="mt-3 hidden px-3 text-xs text-muted md:block">
          Enter: nuevo bloque · / : cambiar tipo · Tab / Shift+Tab: sangría · Retroceso en vacío:
          borrar
        </p>
      )}
    </div>
  );
}

function FilaBloque(props: {
  bloque: Bloque;
  soloLectura: boolean;
  enfocar: { alFinal?: boolean } | null;
  onEnfocado: () => void;
  onEditar: (c: Partial<Bloque>, persistir?: boolean) => void;
  onEnter: () => void;
  onBorrar: () => void;
  onMoverFoco: (d: -1 | 1) => void;
}) {
  const { bloque: b, soloLectura } = props;
  const s = useSortable({ id: b.id });
  const ref = useRef<HTMLTextAreaElement>(null);
  const [texto, setTexto] = useState(b.contenido);
  const [enfocado, setEnfocado] = useState(false);
  const [menu, setMenu] = useState<"barra" | "opciones" | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cambios remotos (otro usuario o la IA): se aplican si no estoy escribiendo en este bloque
  useEffect(() => {
    if (!enfocado) setTexto(b.contenido);
  }, [b.contenido, enfocado]);

  useEffect(() => {
    if (props.enfocar && ref.current) {
      ref.current.focus();
      const fin = props.enfocar.alFinal ? ref.current.value.length : 0;
      ref.current.setSelectionRange(fin, fin);
      props.onEnfocado();
    }
  }, [props.enfocar]); // eslint-disable-line react-hooks/exhaustive-deps

  function guardarTexto(valor: string, inmediato = false) {
    if (temporizador.current) clearTimeout(temporizador.current);
    const f = () => valor !== b.contenido && props.onEditar({ contenido: valor });
    if (inmediato) f();
    else temporizador.current = setTimeout(f, 500);
  }

  function teclas(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      // Enter en una casilla vacía con sangría: la saca un nivel (como Notion)
      if (texto === "" && b.nivel > 0) return props.onEditar({ nivel: b.nivel - 1 });
      guardarTexto(texto, true);
      props.onEnter();
    } else if (e.key === "Backspace" && texto === "") {
      e.preventDefault();
      if (b.nivel > 0) props.onEditar({ nivel: b.nivel - 1 });
      else props.onBorrar();
    } else if (e.key === "Tab") {
      e.preventDefault();
      const nivel = Math.max(0, Math.min(3, b.nivel + (e.shiftKey ? -1 : 1)));
      if (nivel !== b.nivel) props.onEditar({ nivel });
    } else if (e.key === "ArrowUp" && el.selectionStart === 0) {
      e.preventDefault();
      props.onMoverFoco(-1);
    } else if (e.key === "ArrowDown" && el.selectionEnd === el.value.length) {
      e.preventDefault();
      props.onMoverFoco(1);
    } else if (e.key === "Escape") {
      setMenu(null);
    }
  }

  function cambiarTipo(tipo: TipoBloque) {
    setMenu(null);
    const cambios: Partial<Bloque> = { tipo };
    if (texto.startsWith("/")) {
      setTexto("");
      cambios.contenido = "";
    }
    if (tipo === "separador") cambios.contenido = "";
    props.onEditar(cambios);
    setTimeout(() => ref.current?.focus(), 0);
  }

  const color = b.color as Color;
  const estiloTexto =
    b.tipo === "titulo"
      ? "text-lg font-semibold"
      : b.tipo === "checkbox" && b.marcado
        ? "line-through text-muted"
        : "";

  return (
    <div
      ref={s.setNodeRef}
      style={{
        transform: CSS.Transform.toString(s.transform),
        transition: s.transition,
        paddingLeft: b.nivel * 24,
        background: s.isDragging ? undefined : fondoSuave(color),
      }}
      className={`group relative flex items-start gap-1 rounded-lg ${s.isDragging ? "z-10 bg-surface shadow-2xl" : ""}`}
    >
      {!soloLectura && (
        <button
          className="mt-0.5 flex h-9 w-6 shrink-0 cursor-grab touch-none items-center justify-center text-line-2 transition hover:text-muted"
          aria-label="Arrastrar u opciones"
          {...s.attributes}
          {...s.listeners}
          onClick={() => setMenu(menu === "opciones" ? null : "opciones")}
        >
          <GripVertical size={16} strokeWidth={1.8} />
        </button>
      )}
      {b.tipo === "checkbox" && (
        <div className="mt-[11px] mr-1" style={{ "--tc-fill": "var(--accent)" } as React.CSSProperties}>
          <Casilla
            tam="chica"
            marcada={b.marcado}
            deshabilitada={soloLectura}
            onCambio={() => props.onEditar({ marcado: !b.marcado })}
            etiqueta="Marcar"
          />
        </div>
      )}
      {b.tipo === "separador" ? (
        <div className="flex min-h-10 flex-1 items-center" tabIndex={-1}>
          <hr
            className="w-full border-t-2"
            style={{ borderColor: color !== "ninguno" ? COLOR[color].css : "var(--line-2)" }}
          />
          <textarea
            ref={ref}
            className="h-0 w-0 opacity-0"
            readOnly
            onKeyDown={teclas}
            aria-label="Separador"
          />
        </div>
      ) : (
        <textarea
          ref={ref}
          rows={1}
          value={texto}
          readOnly={soloLectura}
          placeholder={
            enfocado ? (b.tipo === "titulo" ? "Título" : "Escribe, o / para cambiar el tipo") : ""
          }
          className={`min-h-10 flex-1 resize-none bg-transparent px-1 py-2 text-base leading-6 text-text outline-none placeholder:text-muted ${estiloTexto}`}
          onFocus={() => setEnfocado(true)}
          onBlur={() => {
            setEnfocado(false);
            guardarTexto(texto, true);
          }}
          onKeyDown={teclas}
          onChange={(e) => {
            const v = e.target.value;
            setTexto(v);
            if (v === "/") setMenu("barra");
            else if (menu === "barra" && !v.startsWith("/")) setMenu(null);
            if (!v.startsWith("/")) guardarTexto(v);
          }}
        />
      )}

      {menu && (
        <div className="animar-aparecer absolute top-10 left-6 z-30 w-60 rounded-[14px] border border-line-2 bg-sheet p-2 shadow-2xl">
          <div className="etiqueta-seccion mb-1 px-2 pt-1">Tipo de bloque</div>
          {TIPOS_BLOQUE.map((t) => (
            <button
              key={t}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => cambiarTipo(t)}
              className={`flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 text-left text-sm transition hover:bg-surface-2 ${b.tipo === t ? "font-semibold text-text" : "text-text-2"}`}
            >
              {(() => {
                const I = NOMBRE_TIPO[t].Icono;
                return <I size={16} strokeWidth={1.8} className="text-muted" />;
              })()}
              {NOMBRE_TIPO[t].nombre}
            </button>
          ))}
          <div className="etiqueta-seccion mt-2 mb-1.5 px-2">Color</div>
          <div className="flex flex-wrap gap-1.5 px-2 pb-1">
            {COLORES.map((c) => (
              <button
                key={c}
                title={COLOR[c].nombre}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  props.onEditar({ color: c });
                  setMenu(null);
                }}
                aria-label={COLOR[c].nombre}
                className={`h-7 w-7 rounded-lg ${c === "ninguno" ? "border-[1.5px] border-dashed border-line-2" : ""}`}
                style={{
                  background: c === "ninguno" ? undefined : COLOR[c].css,
                  boxShadow: b.color === c ? "0 0 0 2px var(--sheet), 0 0 0 4px var(--text-2)" : undefined,
                }}
              />
            ))}
          </div>
          {menu === "opciones" && (
            <button
              onClick={() => {
                setMenu(null);
                props.onBorrar();
              }}
              className="mt-2 flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 text-left text-sm text-danger transition hover:bg-surface-2"
            >
              <Trash2 size={16} strokeWidth={1.8} /> Borrar bloque
            </button>
          )}
        </div>
      )}
    </div>
  );
}
