"use client";
// La tarea como un solo documento: texto, casillas, separadores, títulos y listas mezclados.
// Deshacer lo lleva el historial de la tarea (lib/bloquesTarea.ts), no el editor.
import { bloquesADoc, COLORES, docABloques, type Bloque, type Color, type NodoNota } from "@prodo/core";
import Highlight from "@tiptap/extension-highlight";
import { TaskList } from "@tiptap/extension-list";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { COLOR } from "@/lib/colores";
import { Casillas, type MenuCasilla } from "./casillaNodo";
import { Enlaces } from "./enlaces";

/** Lo que se ve de unos bloques, para saber si el editor ya muestra lo mismo. */
const firma = (bloques: Bloque[]) =>
  JSON.stringify(
    bloques.map((b) => (b.tipo === "checkbox" ? [b.id, b.contenido, b.marcado, b.color, b.nivel] : b.contenido)),
  );

export function NotaTarea({
  tareaId,
  bloques,
  soloLectura,
  onCambio,
  onEditor,
}: {
  tareaId: string;
  bloques: Bloque[];
  soloLectura: boolean;
  /** Recibe cómo quedan los bloques a partir de los que hay. */
  onCambio: (f: (previos: Bloque[]) => Bloque[]) => void;
  onEditor: (e: Editor | null) => void;
}) {
  const cambio = useRef(onCambio);
  cambio.current = onCambio;
  const [menu, setMenu] = useState<MenuCasilla | null>(null);

  const editor = useEditor({
    immediatelyRender: false,
    editable: !soloLectura,
    extensions: [
      StarterKit.configure({
        undoRedo: false,
        heading: { levels: [2] },
        blockquote: false,
        code: false,
        codeBlock: false,
        link: false,
      }),
      Highlight,
      TaskList,
      Enlaces,
      Casillas.configure({ onMenu: (m) => setMenu((a) => (a?.id === m.id ? null : m)) }),
    ],
    content: bloquesADoc(bloques),
    editorProps: {
      attributes: { "aria-label": "Nota", "aria-multiline": "true", role: "textbox" },
    },
    onUpdate: ({ editor }) => {
      const doc = editor.getJSON() as NodoNota;
      cambio.current((previos) => docABloques(doc, previos, tareaId));
    },
    onSelectionUpdate: () => setMenu(null),
  });

  useEffect(() => {
    onEditor(editor);
    return () => onEditor(null);
  }, [editor]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    editor?.setEditable(!soloLectura, false);
  }, [editor, soloLectura]);

  // Cambios de fuera (otra persona, la IA o deshacer)
  useEffect(() => {
    if (!editor) return;
    const doc = bloquesADoc(bloques);
    const visto = docABloques(editor.getJSON() as NodoNota, bloques, tareaId);
    if (firma(visto) === firma(docABloques(doc, bloques, tareaId))) return;
    const { from, to } = editor.state.selection;
    editor.commands.setContent(doc, { emitUpdate: false });
    const fin = editor.state.doc.content.size;
    editor.commands.setTextSelection({ from: Math.min(from, fin), to: Math.min(to, fin) });
  }, [editor, bloques, tareaId]);

  /** Aplica algo a la casilla del menú abierto. */
  function enCasilla(f: (pos: number, tam: number, sola: boolean) => void) {
    editor?.state.doc.descendants((nodo, pos, padre) => {
      if (nodo.type.name === "taskItem" && nodo.attrs.id === menu?.id) f(pos, nodo.nodeSize, padre?.childCount === 1);
    });
    setMenu(null);
  }

  const elegido = bloques.find((b) => b.id === menu?.id)?.color;

  return (
    <div className={`nota px-3 ${soloLectura ? "solo-lectura" : ""}`} data-vacia={bloques.length === 0}>
      <EditorContent editor={editor} />
      {menu && !soloLectura && (
        <div
          className="animar-aparecer absolute left-3 z-30 w-60 rounded-[14px] border border-line-2 bg-sheet p-2 shadow-2xl"
          style={{ top: menu.arriba }}
        >
          <div className="etiqueta-seccion mb-1.5 px-2 pt-1">Color</div>
          <div className="flex flex-wrap gap-1.5 px-2 pb-2">
            {COLORES.map((c: Color) => (
              <button
                key={c}
                title={COLOR[c].nombre}
                aria-label={COLOR[c].nombre}
                onClick={() => enCasilla((pos) => editor!.view.dispatch(editor!.state.tr.setNodeAttribute(pos, "color", c)))}
                className={`h-7 w-7 rounded-lg ${c === "ninguno" ? "border-[1.5px] border-dashed border-line-2" : ""}`}
                style={{
                  background: c === "ninguno" ? undefined : COLOR[c].css,
                  boxShadow: elegido === c ? "0 0 0 2px var(--sheet), 0 0 0 4px var(--text-2)" : undefined,
                }}
              />
            ))}
          </div>
          <button
            className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 text-left text-sm text-danger transition hover:bg-surface-2"
            onClick={() =>
              enCasilla((pos, tam, sola) =>
                editor!.view.dispatch(editor!.state.tr.delete(pos - (sola ? 1 : 0), pos + tam + (sola ? 1 : 0))),
              )
            }
          >
            <Trash2 size={16} strokeWidth={1.8} /> Borrar casilla
          </button>
        </div>
      )}
    </div>
  );
}
