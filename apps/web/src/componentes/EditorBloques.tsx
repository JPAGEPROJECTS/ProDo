"use client";
// Contenido de una tarea: arriba la nota (un texto continuo con formato) y abajo las casillas.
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
  notaDeBloques,
  nuevoId,
  renglonesPegados,
  textoPlano,
  type Bloque,
  type Color,
} from "@prodo/core";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  GripVertical,
  Heading,
  Highlighter,
  Italic,
  List,
  ListChecks,
  ListOrdered,
  Plus,
  Redo2,
  Rows3,
  Strikethrough,
  TextSelect,
  Trash2,
  Underline,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useBloquesTarea } from "@/lib/bloquesTarea";
import { COLOR, fondoSuave } from "@/lib/colores";
import type { TareaDetalle } from "@/lib/datos";
import { NotaTarea, notaDelEditor } from "./NotaTarea";
import { Casilla } from "./ui";

const esCasilla = (b: Bloque) => b.tipo === "checkbox";

export function EditorBloques({
  tarea,
  soloLectura,
}: {
  tarea: TareaDetalle;
  soloLectura: boolean;
}) {
  const { cambiar, deshacer, rehacer, puedeDeshacer, puedeRehacer } = useBloquesTarea(tarea.id);
  const casillas = tarea.bloques.filter(esCasilla);
  const nota = notaDeBloques(tarea.bloques);
  const [enfocar, setEnfocar] = useState<{ id: string; en?: number } | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const moviendoTexto = useRef(false);
  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
  );

  const nuevaCasilla = (contenido = "", nivel = 0): Bloque => ({
    id: nuevoId(),
    tarea_id: tarea.id,
    tipo: "checkbox",
    contenido,
    marcado: false,
    color: "ninguno",
    nivel,
    posicion: 0,
    creado_en: new Date().toISOString(),
  });

  /** Deja toda la nota en un solo bloque de texto (también junta los bloques de tareas antiguas). */
  function conNota(bloques: Bloque[], texto: string) {
    const resto = bloques.filter(esCasilla);
    if (!texto) return resto;
    const base = bloques.find((b) => !esCasilla(b));
    const bloque: Bloque = {
      ...(base ?? nuevaCasilla()),
      tipo: "texto",
      contenido: texto,
      marcado: false,
      color: "ninguno",
      nivel: 0,
    };
    return [bloque, ...resto];
  }

  const cambiarBloque = (id: string, cambios: Partial<Bloque>, grupo?: string) =>
    cambiar((l) => l.map((b) => (b.id === id ? { ...b, ...cambios } : b)), grupo);

  function insertarDespues(id: string | null, nuevas: Bloque[], cambios?: Partial<Bloque>) {
    cambiar((l) => {
      const copia = l.map((b) => (b.id === id && cambios ? { ...b, ...cambios } : b));
      const i = id ? copia.findIndex((b) => b.id === id) + 1 : copia.length;
      copia.splice(i, 0, ...nuevas);
      return copia;
    });
  }

  function agregar(despuesDe: string | null, nivel = 0) {
    const nueva = nuevaCasilla("", nivel);
    insertarDespues(despuesDe, [nueva]);
    setEnfocar({ id: nueva.id });
  }

  function borrar(id: string) {
    const i = casillas.findIndex((b) => b.id === id);
    const previa = casillas[i - 1];
    cambiar((l) => l.filter((b) => b.id !== id));
    if (previa) setEnfocar({ id: previa.id, en: previa.contenido.length });
  }

  function pegar(b: Bloque, renglones: string[], desde: number, hasta: number) {
    const resto = renglones.slice(1).map((t) => nuevaCasilla(t, b.nivel));
    const ultima = resto.at(-1)!;
    const fin = ultima.contenido.length;
    ultima.contenido += b.contenido.slice(hasta);
    insertarDespues(b.id, resto, { contenido: b.contenido.slice(0, desde) + renglones[0] });
    setEnfocar({ id: ultima.id, en: fin });
  }

  function separar(b: Bloque) {
    const [primero, ...resto] = renglonesPegados(b.contenido);
    insertarDespues(
      b.id,
      resto.map((t) => nuevaCasilla(t, b.nivel)),
      { contenido: primero ?? "" },
    );
  }

  /** Los renglones seleccionados de la nota (o el del cursor) pasan a casillas. */
  function aCasillas() {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const trozos: { desde: number; hasta: number; texto: string }[] = [];
    editor.state.doc.nodesBetween(from, to, (nodo, pos, padre) => {
      if (!nodo.isTextblock) return;
      // Un renglón con viñeta se quita entero, para no dejar la viñeta vacía
      const item = padre?.type.name === "listItem" && padre.childCount === 1;
      const desde = item ? pos - 1 : pos;
      const hasta = desde + (item ? padre.nodeSize : nodo.nodeSize);
      trozos.push({ desde, hasta, texto: nodo.textBetween(0, nodo.content.size, "\n", "\n") });
      return false;
    });
    const textos = trozos.flatMap((t) => t.texto.split("\n")).filter((t) => t.trim());
    if (!textos.length) return;
    moviendoTexto.current = true;
    editor.commands.deleteRange({ from: trozos[0]!.desde, to: trozos.at(-1)!.hasta });
    moviendoTexto.current = false;
    const texto = notaDelEditor(editor);
    cambiar((l) => [...conNota(l, texto), ...textos.map((t) => nuevaCasilla(t.trim()))]);
  }

  /** Casillas (una o todas) al final de la nota. */
  function aLaNota(ids: string[]) {
    cambiar((l) => {
      const pasan = l.filter((b) => ids.includes(b.id));
      // El contenido de una casilla es texto tal cual: se protege para que no se lea como formato
      const textos = pasan.map((b) => b.contenido.replace(/[\\*~+=]/g, "\\$&"));
      const texto = [notaDeBloques(l), ...textos].filter(Boolean).join("\n");
      return conNota(
        l.filter((b) => !ids.includes(b.id)),
        texto,
      );
    });
  }

  function soltar(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const orden = arrayMove(
      casillas,
      casillas.findIndex((b) => b.id === e.active.id),
      casillas.findIndex((b) => b.id === e.over!.id),
    );
    cambiar((l) => l.map((b) => (esCasilla(b) ? orden.shift()! : b)));
  }

  function atajos(e: React.KeyboardEvent) {
    if (soloLectura || !(e.ctrlKey || e.metaKey)) return;
    const tecla = e.key.toLowerCase();
    if (tecla !== "z" && tecla !== "y") return;
    e.preventDefault();
    e.stopPropagation();
    if (tecla === "y" || e.shiftKey) rehacer();
    else deshacer();
  }

  return (
    <div className="flex flex-col pb-24" onKeyDownCapture={atajos}>
      {!soloLectura && (
        <Barra
          editor={editor}
          onDeshacer={deshacer}
          onRehacer={rehacer}
          puedeDeshacer={puedeDeshacer}
          puedeRehacer={puedeRehacer}
          onACasillas={aCasillas}
        />
      )}
      <NotaTarea
        valor={nota}
        soloLectura={soloLectura}
        onEditor={setEditor}
        onCambio={(t) => {
          if (!moviendoTexto.current) cambiar((l) => conNota(l, t), "nota");
        }}
      />

      {(casillas.length > 0 || !soloLectura) && (
        <div className="mt-5 mb-1 flex min-h-11 items-center gap-2 border-t border-line px-3 pt-2">
          <span className="etiqueta-seccion flex-1">
            Casillas{" "}
            {casillas.length > 0 && (
              <span className="tabular-nums">
                {casillas.filter((b) => b.marcado).length}/{casillas.length}
              </span>
            )}
          </span>
          {!soloLectura && casillas.length > 0 && (
            <button
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-muted transition hover:bg-surface-2 hover:text-text"
              onClick={() => aLaNota(casillas.map((b) => b.id))}
            >
              <TextSelect size={16} strokeWidth={1.8} /> Pasar a la nota
            </button>
          )}
        </div>
      )}
      <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={soltar}>
        <SortableContext
          items={casillas.map((b) => b.id)}
          strategy={verticalListSortingStrategy}
          disabled={soloLectura}
        >
          {casillas.map((b, i) => (
            <FilaCasilla
              key={b.id}
              bloque={b}
              soloLectura={soloLectura}
              enfocar={enfocar?.id === b.id ? enfocar : null}
              onEnfocado={() => setEnfocar(null)}
              onEditar={(c, grupo) => cambiarBloque(b.id, c, grupo)}
              onEnter={() => agregar(b.id, b.nivel)}
              onBorrar={() => borrar(b.id)}
              onPegar={(r, desde, hasta) => pegar(b, r, desde, hasta)}
              onSeparar={() => separar(b)}
              onALaNota={() => aLaNota([b.id])}
              onMoverFoco={(d) => {
                const otra = casillas[i + d];
                if (otra) setEnfocar({ id: otra.id, en: d < 0 ? otra.contenido.length : 0 });
              }}
            />
          ))}
        </SortableContext>
      </DndContext>
      {!soloLectura && (
        <button
          className="mx-2 mt-1 inline-flex min-h-11 items-center gap-2 self-start rounded-lg px-2 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-text"
          onClick={() => agregar(null)}
        >
          <Plus size={16} strokeWidth={2} /> Añadir casilla
        </button>
      )}
    </div>
  );
}

function Barra({
  editor,
  onDeshacer,
  onRehacer,
  puedeDeshacer,
  puedeRehacer,
  onACasillas,
}: {
  editor: Editor | null;
  onDeshacer: () => void;
  onRehacer: () => void;
  puedeDeshacer: boolean;
  puedeRehacer: boolean;
  onACasillas: () => void;
}) {
  const activos = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      ["bold", "italic", "underline", "strike", "highlight", "heading", "bulletList", "orderedList"].filter(
        (m) => e?.isActive(m),
      ),
  });
  const formato: [string, string, LucideIcon, (e: Editor) => void][] = [
    ["bold", "Negrita", Bold, (e) => e.chain().focus().toggleBold().run()],
    ["italic", "Cursiva", Italic, (e) => e.chain().focus().toggleItalic().run()],
    ["underline", "Subrayado", Underline, (e) => e.chain().focus().toggleUnderline().run()],
    ["strike", "Tachado", Strikethrough, (e) => e.chain().focus().toggleStrike().run()],
    ["highlight", "Resaltado", Highlighter, (e) => e.chain().focus().toggleHighlight().run()],
    ["heading", "Título", Heading, (e) => e.chain().focus().toggleHeading({ level: 2 }).run()],
    ["bulletList", "Viñetas", List, (e) => e.chain().focus().toggleBulletList().run()],
    ["orderedList", "Numeración", ListOrdered, (e) => e.chain().focus().toggleOrderedList().run()],
  ];
  const boton = (nombre: string, Icono: LucideIcon, alPulsar: () => void, activo = false, apagado = false) => (
    <button
      key={nombre}
      type="button"
      aria-label={nombre}
      title={nombre}
      aria-pressed={activo}
      disabled={apagado}
      // Sin esto, tocar el botón quita la selección y cierra el teclado
      onMouseDown={(e) => e.preventDefault()}
      onClick={alPulsar}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-lg transition disabled:opacity-35 ${activo ? "bg-accent-soft text-accent-text" : "text-text-2 hover:bg-surface-2"}`}
    >
      <Icono size={18} strokeWidth={1.8} />
    </button>
  );
  return (
    <div
      role="toolbar"
      aria-label="Formato"
      className="sticky top-[58px] z-10 mb-2 flex flex-wrap items-center border-b border-line bg-bg/95 px-1 backdrop-blur"
    >
      {boton("Deshacer", Undo2, onDeshacer, false, !puedeDeshacer)}
      {boton("Rehacer", Redo2, onRehacer, false, !puedeRehacer)}
      <span className="mx-1 h-5 w-px bg-line-2" aria-hidden />
      {formato.map(([id, nombre, Icono, f]) =>
        boton(nombre, Icono, () => editor && f(editor), activos?.includes(id), !editor),
      )}
      {boton("Pasar renglones a casillas", ListChecks, onACasillas, false, !editor)}
    </div>
  );
}

function FilaCasilla(props: {
  bloque: Bloque;
  soloLectura: boolean;
  enfocar: { en?: number } | null;
  onEnfocado: () => void;
  onEditar: (c: Partial<Bloque>, grupo?: string) => void;
  onEnter: () => void;
  onBorrar: () => void;
  onPegar: (renglones: string[], desde: number, hasta: number) => void;
  onSeparar: () => void;
  onALaNota: () => void;
  onMoverFoco: (d: -1 | 1) => void;
}) {
  const { bloque: b, soloLectura } = props;
  const s = useSortable({ id: b.id });
  const ref = useRef<HTMLTextAreaElement>(null);
  const [menu, setMenu] = useState(false);

  // Antes de pintar, para que lo que se teclea después de Enter caiga en la casilla nueva
  useLayoutEffect(() => {
    if (props.enfocar && ref.current) {
      ref.current.focus();
      const en = props.enfocar.en ?? 0;
      ref.current.setSelectionRange(en, en);
      props.onEnfocado();
    }
  }, [props.enfocar]); // eslint-disable-line react-hooks/exhaustive-deps

  function teclas(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      // Enter en una casilla vacía con sangría: la saca un nivel
      if (b.contenido === "" && b.nivel > 0) return props.onEditar({ nivel: b.nivel - 1 });
      props.onEnter();
    } else if (e.key === "Backspace" && b.contenido === "") {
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
      setMenu(false);
    }
  }

  const color = b.color as Color;
  const opcion =
    "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 text-left text-sm transition hover:bg-surface-2";
  const hacer = (f: () => void) => () => {
    setMenu(false);
    f();
  };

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
          className="mt-0.5 flex h-10 w-7 shrink-0 cursor-grab touch-none items-center justify-center text-line-2 transition hover:text-muted"
          aria-label="Arrastrar u opciones"
          {...s.attributes}
          {...s.listeners}
          onClick={() => setMenu(!menu)}
        >
          <GripVertical size={16} strokeWidth={1.8} />
        </button>
      )}
      <div className="mt-[11px] mr-1" style={{ "--tc-fill": "var(--accent)" } as React.CSSProperties}>
        <Casilla
          tam="chica"
          marcada={b.marcado}
          deshabilitada={soloLectura}
          onCambio={() => props.onEditar({ marcado: !b.marcado })}
          etiqueta="Marcar"
        />
      </div>
      <textarea
        ref={ref}
        rows={1}
        value={b.contenido}
        readOnly={soloLectura}
        aria-label="Casilla"
        className={`min-h-10 flex-1 resize-none bg-transparent px-1 py-2 text-base leading-6 outline-none ${b.marcado ? "text-muted line-through" : "text-text"}`}
        onKeyDown={teclas}
        onChange={(e) => props.onEditar({ contenido: e.target.value }, `casilla:${b.id}`)}
        onPaste={(e) => {
          if (soloLectura) return;
          const renglones = renglonesPegados(e.clipboardData.getData("text/plain"));
          if (renglones.length < 2) return;
          e.preventDefault();
          const el = e.currentTarget;
          props.onPegar(renglones, el.selectionStart, el.selectionEnd);
        }}
      />

      {menu && (
        <div className="animar-aparecer absolute top-10 left-6 z-30 w-60 rounded-[14px] border border-line-2 bg-sheet p-2 shadow-2xl">
          <div className="etiqueta-seccion mb-1.5 px-2 pt-1">Color</div>
          <div className="flex flex-wrap gap-1.5 px-2 pb-2">
            {COLORES.map((c) => (
              <button
                key={c}
                title={COLOR[c].nombre}
                onClick={hacer(() => props.onEditar({ color: c }))}
                aria-label={COLOR[c].nombre}
                className={`h-7 w-7 rounded-lg ${c === "ninguno" ? "border-[1.5px] border-dashed border-line-2" : ""}`}
                style={{
                  background: c === "ninguno" ? undefined : COLOR[c].css,
                  boxShadow: b.color === c ? "0 0 0 2px var(--sheet), 0 0 0 4px var(--text-2)" : undefined,
                }}
              />
            ))}
          </div>
          {textoPlano(b.contenido).includes("\n") && (
            <button onClick={hacer(props.onSeparar)} className={`${opcion} text-text-2`}>
              <Rows3 size={16} strokeWidth={1.8} className="text-muted" /> Una casilla por renglón
            </button>
          )}
          <button onClick={hacer(props.onALaNota)} className={`${opcion} text-text-2`}>
            <TextSelect size={16} strokeWidth={1.8} className="text-muted" /> Pasar a la nota
          </button>
          <button onClick={hacer(props.onBorrar)} className={`${opcion} text-danger`}>
            <Trash2 size={16} strokeWidth={1.8} /> Borrar casilla
          </button>
        </div>
      )}
    </div>
  );
}
