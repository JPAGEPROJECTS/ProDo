// La casilla como un renglón más de la nota: marcar, sangría, pegar varios renglones y arrastrar con asa.
import { nuevoId, renglonesPegados } from "@prodo/core";
import { TaskItem } from "@tiptap/extension-list";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

export interface MenuCasilla {
  id: string;
  /** Distancia desde arriba de la nota, para colocar el menú. */
  arriba: number;
}

const svg = (contenido: string, grosor = 1.8) =>
  `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="${grosor}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${contenido}</svg>`;
const ASA = svg(
  [9, 15].flatMap((x) => [5, 12, 19].map((y) => `<circle cx="${x}" cy="${y}" r="1"/>`)).join(""),
);
const PALOMITA = svg('<path d="M20 6 9 17l-5-5"/>', 3);

interface Fila {
  pos: number;
  tam: number;
  casilla: boolean;
  dom: HTMLElement;
}

/** Los renglones entre los que se puede soltar: cada casilla y cada párrafo, lista o separador. */
function filas(view: EditorView) {
  const r: Fila[] = [];
  const poner = (pos: number, tam: number, casilla: boolean) => {
    const dom = view.nodeDOM(pos);
    if (dom instanceof HTMLElement) r.push({ pos, tam, casilla, dom });
  };
  view.state.doc.forEach((nodo, pos) => {
    if (nodo.type.name === "taskList") nodo.forEach((item, dentro) => poner(pos + 1 + dentro, item.nodeSize, true));
    else poner(pos, nodo.nodeSize, false);
  });
  return r;
}

function mover(view: EditorView, desde: number, destino: Fila, despues: boolean) {
  const { state } = view;
  const item = state.doc.nodeAt(desde);
  if (!item) return;
  let hacia = destino.pos + (despues ? destino.tam : 0);
  if (hacia >= desde && hacia <= desde + item.nodeSize) return;
  const lista = state.doc.resolve(desde).parent;
  const sola = lista.childCount === 1;
  const tr = state.tr.delete(desde - (sola ? 1 : 0), desde + item.nodeSize + (sola ? 1 : 0));
  hacia = tr.mapping.map(hacia);
  // Junto a otra casilla entra en su lista; junto a un párrafo necesita la suya
  tr.insert(hacia, destino.casilla ? item : state.schema.nodes.taskList!.create(null, item));
  view.dispatch(tr);
}

function contenedorQueSeDesplaza(el: HTMLElement | null) {
  while (el && !(el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)))
    el = el.parentElement;
  return el ?? (document.scrollingElement as HTMLElement);
}

export const Casillas = TaskItem.extend<{ onMenu: (m: MenuCasilla) => void; nested: boolean }>({
  content: "paragraph",

  addOptions() {
    return { ...this.parent!(), onMenu: () => {}, nested: false };
  },

  addAttributes() {
    return {
      checked: { default: false, keepOnSplit: false },
      id: { default: null, keepOnSplit: false },
      color: { default: "ninguno" },
      nivel: { default: 0 },
    };
  },

  addKeyboardShortcuts() {
    const actual = () => {
      const { $from, empty } = this.editor.state.selection;
      if ($from.depth < 2 || $from.node(-1).type.name !== this.name) return null;
      return { nodo: $from.node(-1), inicio: $from.parentOffset === 0 && empty, vacia: $from.parent.content.size === 0 };
    };
    const nivel = (d: number) => {
      const a = actual();
      if (!a) return false;
      const n = Math.max(0, Math.min(3, a.nodo.attrs.nivel + d));
      return this.editor.commands.updateAttributes(this.name, { nivel: n });
    };
    return {
      Enter: () => {
        const a = actual();
        if (a?.vacia && a.nodo.attrs.nivel > 0) return nivel(-1);
        // En una casilla vacía, Enter vuelve a texto normal
        if (a?.vacia) return this.editor.commands.liftListItem(this.name);
        return this.editor.commands.splitListItem(this.name);
      },
      Backspace: () => {
        const a = actual();
        if (!a?.inicio) return false;
        return a.nodo.attrs.nivel > 0 ? nivel(-1) : this.editor.commands.liftListItem(this.name);
      },
      Tab: () => nivel(1),
      "Shift-Tab": () => nivel(-1),
    };
  },

  addProseMirrorPlugins() {
    const tipo = this.name;
    return [
      new Plugin({
        // Toda casilla tiene un id propio (al partir o copiar una, la nueva recibe otro)
        appendTransaction: (trs, _antes, estado) => {
          if (!trs.some((t) => t.docChanged)) return null;
          const vistos = new Set<string>();
          const tr = estado.tr;
          estado.doc.descendants((nodo, pos) => {
            if (nodo.type.name !== tipo) return;
            const id = nodo.attrs.id as string | null;
            if (id && !vistos.has(id)) return void vistos.add(id);
            tr.setNodeMarkup(pos, undefined, { ...nodo.attrs, id: nuevoId(), checked: id ? false : nodo.attrs.checked });
          });
          return tr.docChanged ? tr : null;
        },
        props: {
          // Pegar varios renglones dentro de una casilla crea una casilla por renglón
          handlePaste: (view, e) => {
            const { $from } = view.state.selection;
            if ($from.depth < 2 || $from.node(-1).type.name !== tipo) return false;
            const renglones = renglonesPegados(e.clipboardData?.getData("text/plain") ?? "");
            if (renglones.length < 2) return false;
            const tr = view.state.tr.insertText(renglones[0]!);
            for (const r of renglones.slice(1)) {
              tr.split(tr.selection.from, 2);
              tr.insertText(r);
            }
            view.dispatch(tr.scrollIntoView());
            return true;
          },
        },
      }),
    ];
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      let actual = node;
      const li = document.createElement("li");
      const asa = document.createElement("button");
      const marca = document.createElement("button");
      const texto = document.createElement("div");
      li.className = "casilla-fila";
      asa.type = marca.type = "button";
      asa.className = "casilla-asa";
      asa.innerHTML = ASA;
      asa.setAttribute("aria-label", "Arrastrar u opciones");
      marca.className = "casilla-marca";
      marca.innerHTML = `<span>${PALOMITA}</span>`;
      marca.setAttribute("role", "checkbox");
      marca.setAttribute("aria-label", "Marcar");
      asa.contentEditable = marca.contentEditable = "false";
      texto.className = "casilla-texto";
      li.append(asa, marca, texto);

      const pintar = () => {
        li.dataset.checked = String(actual.attrs.checked);
        li.dataset.color = actual.attrs.color;
        li.dataset.nivel = String(actual.attrs.nivel);
        marca.setAttribute("aria-checked", String(actual.attrs.checked));
      };
      pintar();

      marca.addEventListener("mousedown", (e) => e.preventDefault());
      marca.addEventListener("click", () => {
        const pos = getPos();
        if (!editor.isEditable || pos === undefined) return;
        editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, "checked", !actual.attrs.checked));
      });

      asa.addEventListener("pointerdown", (ev) => {
        const pos = getPos();
        const nota = li.closest<HTMLElement>(".nota");
        if (!editor.isEditable || pos === undefined || !nota) return;
        ev.preventDefault();
        asa.setPointerCapture(ev.pointerId);
        const linea = document.createElement("div");
        linea.className = "casilla-destino";
        const caja = contenedorQueSeDesplaza(nota);
        let arrastrando = false;
        let destino: { fila: Fila; despues: boolean } | null = null;
        const alMover = (e: PointerEvent) => {
          if (!arrastrando && Math.abs(e.clientY - ev.clientY) < 6) return;
          if (!arrastrando) {
            arrastrando = true;
            li.classList.add("arrastrando");
            nota.append(linea);
          }
          if (e.clientY < 140) caja.scrollBy(0, -12);
          else if (e.clientY > window.innerHeight - 70) caja.scrollBy(0, 12);
          const todas = filas(editor.view);
          const fila =
            todas.find((f) => e.clientY < f.dom.getBoundingClientRect().bottom) ?? todas.at(-1);
          if (!fila) return;
          const r = fila.dom.getBoundingClientRect();
          const despues = e.clientY > r.top + r.height / 2;
          destino = { fila, despues };
          linea.style.top = `${(despues ? r.bottom : r.top) - nota.getBoundingClientRect().top - 1}px`;
        };
        const acabar = (e: PointerEvent) => {
          asa.removeEventListener("pointermove", alMover);
          asa.removeEventListener("pointerup", acabar);
          asa.removeEventListener("pointercancel", acabar);
          linea.remove();
          li.classList.remove("arrastrando");
          if (e.type !== "pointerup") return;
          const desde = getPos();
          if (desde === undefined) return;
          if (!arrastrando)
            this.options.onMenu({
              id: actual.attrs.id,
              arriba: li.getBoundingClientRect().bottom - nota.getBoundingClientRect().top,
            });
          else if (destino) mover(editor.view, desde, destino.fila, destino.despues);
        };
        asa.addEventListener("pointermove", alMover);
        asa.addEventListener("pointerup", acabar);
        asa.addEventListener("pointercancel", acabar);
      });

      return {
        dom: li,
        contentDOM: texto,
        update: (nuevo) => {
          if (nuevo.type !== actual.type) return false;
          actual = nuevo;
          pintar();
          return true;
        },
        stopEvent: (e) => asa.contains(e.target as Node) || marca.contains(e.target as Node),
        ignoreMutation: (m) => !texto.contains(m.target),
      };
    };
  },
});
