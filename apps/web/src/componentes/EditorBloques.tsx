"use client";
// Contenido de una tarea: la barra (deshacer, insertar y formato) y el documento.
import type { Bloque } from "@prodo/core";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  Heading,
  Highlighter,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { useBloquesTarea } from "@/lib/bloquesTarea";
import type { TareaDetalle } from "@/lib/datos";
import { NotaTarea } from "./NotaTarea";
import { conProtocolo } from "./enlaces";

/** Lo que no es escribir: si cambia, el paso de deshacer no se junta con el anterior. */
const forma = (l: Bloque[]) => l.map((b) => `${b.id}${b.marcado}${b.color}${b.nivel}`).join();

export function EditorBloques({
  tarea,
  soloLectura,
}: {
  tarea: TareaDetalle;
  soloLectura: boolean;
}) {
  const { cambiar, deshacer, rehacer, puedeDeshacer, puedeRehacer } = useBloquesTarea(tarea.id);
  const [editor, setEditor] = useState<Editor | null>(null);

  function escribir(f: (previos: Bloque[]) => Bloque[]) {
    const nuevos = f(tarea.bloques);
    const grupo = forma(nuevos) === forma(tarea.bloques) ? "texto" : undefined;
    cambiar(f, grupo);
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
        />
      )}
      <NotaTarea
        key={tarea.id}
        tareaId={tarea.id}
        bloques={tarea.bloques}
        soloLectura={soloLectura}
        onCambio={escribir}
        onEditor={setEditor}
      />
    </div>
  );
}

function insertarEnlace(e: Editor) {
  const url = window.prompt("Pega la dirección del enlace")?.trim();
  if (!url) return;
  if (/\s/.test(url) || !url.includes(".")) return void window.alert("Esa dirección no parece válida.");
  const antes = e.state.doc.textBetween(Math.max(0, e.state.selection.from - 1), e.state.selection.from);
  e.chain().focus().insertContent({ type: "text", text: `${antes.trim() ? " " : ""}${conProtocolo(url)} ` }).run();
}

function Barra({
  editor,
  onDeshacer,
  onRehacer,
  puedeDeshacer,
  puedeRehacer,
}: {
  editor: Editor | null;
  onDeshacer: () => void;
  onRehacer: () => void;
  puedeDeshacer: boolean;
  puedeRehacer: boolean;
}) {
  const activos = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      ["taskList", "bold", "italic", "underline", "strike", "highlight", "heading", "bulletList", "orderedList"].filter(
        (m) => e?.isActive(m),
      ),
  });
  const botones: [string, string, LucideIcon, (e: Editor) => void][] = [
    [
      "taskList",
      "Casilla",
      ListChecks,
      // Un título o una viñeta primero vuelven a texto normal
      (e) =>
        e.isActive("taskList")
          ? e.chain().focus().toggleTaskList().run()
          : e.chain().focus().clearNodes().toggleTaskList().run(),
    ],
    ["horizontalRule", "Separador", Minus, (e) => e.chain().focus().setHorizontalRule().run()],
    ["heading", "Título", Heading, (e) => e.chain().focus().toggleHeading({ level: 2 }).run()],
    ["bold", "Negrita", Bold, (e) => e.chain().focus().toggleBold().run()],
    ["italic", "Cursiva", Italic, (e) => e.chain().focus().toggleItalic().run()],
    ["underline", "Subrayado", Underline, (e) => e.chain().focus().toggleUnderline().run()],
    ["strike", "Tachado", Strikethrough, (e) => e.chain().focus().toggleStrike().run()],
    ["highlight", "Resaltado", Highlighter, (e) => e.chain().focus().toggleHighlight().run()],
    ["bulletList", "Viñetas", List, (e) => e.chain().focus().toggleBulletList().run()],
    ["orderedList", "Numeración", ListOrdered, (e) => e.chain().focus().toggleOrderedList().run()],
    ["enlace", "Enlace", Link2, insertarEnlace],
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
      className="sticky top-[58px] z-10 [@media(max-height:560px)]:static mb-2 flex flex-wrap items-center border-b border-line bg-bg/95 px-1 backdrop-blur"
    >
      {boton("Deshacer", Undo2, onDeshacer, false, !puedeDeshacer)}
      {boton("Rehacer", Redo2, onRehacer, false, !puedeRehacer)}
      <span className="mx-1 h-5 w-px bg-line-2" aria-hidden />
      {botones.map(([id, nombre, Icono, f]) =>
        boton(nombre, Icono, () => editor && f(editor), activos?.includes(id), !editor),
      )}
    </div>
  );
}
