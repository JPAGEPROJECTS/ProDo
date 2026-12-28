"use client";
// La nota de la tarea: un solo texto continuo con formato. Deshacer lo lleva el historial de la tarea.
import { docANota, notaADoc, type NodoNota } from "@prodo/core";
import Highlight from "@tiptap/extension-highlight";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef } from "react";

export const notaDelEditor = (e: Editor) => docANota(e.getJSON() as NodoNota);

export function NotaTarea({
  valor,
  soloLectura,
  onCambio,
  onEditor,
}: {
  valor: string;
  soloLectura: boolean;
  onCambio: (nota: string) => void;
  onEditor: (e: Editor | null) => void;
}) {
  const cambio = useRef(onCambio);
  cambio.current = onCambio;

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
    ],
    content: notaADoc(valor),
    editorProps: {
      attributes: { "aria-label": "Nota", "aria-multiline": "true", role: "textbox" },
    },
    onUpdate: ({ editor }) => cambio.current(notaDelEditor(editor)),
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
    if (!editor || notaDelEditor(editor) === docANota(notaADoc(valor))) return;
    const { from, to } = editor.state.selection;
    editor.commands.setContent(notaADoc(valor), { emitUpdate: false });
    const fin = editor.state.doc.content.size;
    editor.commands.setTextSelection({ from: Math.min(from, fin), to: Math.min(to, fin) });
  }, [editor, valor]);

  return (
    <div className="nota px-3" data-vacia={!valor}>
      <EditorContent editor={editor} />
    </div>
  );
}
