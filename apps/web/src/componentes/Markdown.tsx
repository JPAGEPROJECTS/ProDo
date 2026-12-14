"use client";
// Markdown mínimo y seguro para las respuestas de la IA: se arma con elementos de React,
// nunca con HTML crudo. Soporta **negrita**, *cursiva*, `código`, listas y párrafos.
import { Fragment, type ReactNode } from "react";

function enLinea(texto: string): ReactNode[] {
  const partes: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;
  let ultimo = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(texto))) {
    if (m.index > ultimo) partes.push(texto.slice(ultimo, m.index));
    const t = m[0];
    if (t.startsWith("**") || t.startsWith("__")) partes.push(<b key={i++}>{t.slice(2, -2)}</b>);
    else if (t.startsWith("`"))
      partes.push(
        <code key={i++} className="rounded bg-surface-2 px-1 py-0.5 text-[0.9em]">
          {t.slice(1, -1)}
        </code>,
      );
    else partes.push(<em key={i++}>{t.slice(1, -1)}</em>);
    ultimo = m.index + t.length;
  }
  if (ultimo < texto.length) partes.push(texto.slice(ultimo));
  return partes;
}

export function Markdown({ texto }: { texto: string }) {
  const lineas = texto.replace(/\r/g, "").split("\n");
  const bloques: ReactNode[] = [];
  let lista: { ordenada: boolean; items: string[] } | null = null;
  let parrafo: string[] = [];

  const cerrarParrafo = () => {
    if (parrafo.length) {
      const k = bloques.length;
      bloques.push(
        <p key={k}>
          {parrafo.map((l, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              {enLinea(l)}
            </Fragment>
          ))}
        </p>,
      );
      parrafo = [];
    }
  };
  const cerrarLista = () => {
    if (lista) {
      const k = bloques.length;
      const items = lista.items.map((it, j) => <li key={j}>{enLinea(it)}</li>);
      bloques.push(
        lista.ordenada ? (
          <ol key={k} className="list-decimal space-y-1 pl-5">
            {items}
          </ol>
        ) : (
          <ul key={k} className="list-disc space-y-1 pl-5 marker:text-muted">
            {items}
          </ul>
        ),
      );
      lista = null;
    }
  };

  for (const l of lineas) {
    const vineta = l.match(/^\s*[-*•]\s+(.*)$/);
    const numero = l.match(/^\s*\d+[.)]\s+(.*)$/);
    const titulo = l.match(/^\s*#{1,6}\s+(.*)$/);
    if (vineta || numero) {
      cerrarParrafo();
      const ordenada = Boolean(numero);
      if (lista && lista.ordenada !== ordenada) cerrarLista();
      lista ??= { ordenada, items: [] };
      lista.items.push((vineta ?? numero)![1]);
    } else if (titulo) {
      cerrarParrafo();
      cerrarLista();
      bloques.push(
        <p key={bloques.length} className="font-semibold text-text">
          {enLinea(titulo[1])}
        </p>,
      );
    } else if (!l.trim()) {
      cerrarParrafo();
      cerrarLista();
    } else {
      cerrarLista();
      parrafo.push(l);
    }
  }
  cerrarParrafo();
  cerrarLista();
  return <div className="space-y-2 [&_b]:font-semibold [&_b]:text-text">{bloques}</div>;
}
