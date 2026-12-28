// Enlaces de la nota: las direcciones se ven como enlace y al tocarlas se abren. En la base sigue
// siendo texto normal, así que widgets, reloj e IA no cambian.
import { Browser } from "@capacitor/browser";
import { Extension } from "@tiptap/react";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { esNativo } from "@/lib/plataforma";

const DIRECCION = /(?:https?:\/\/|www\.)[^\s<>"]+/gi;

export const conProtocolo = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);

function abrir(url: string) {
  if (esNativo()) return void Browser.open({ url });
  window.open(url, "_blank", "noopener,noreferrer");
}

const enlaceDe = (e: Event) => (e.target as HTMLElement).closest?.<HTMLElement>("[data-enlace]");

export const Enlaces = Extension.create({
  name: "enlaces",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations(estado) {
            const marcas: Decoration[] = [];
            estado.doc.descendants((nodo, pos) => {
              if (!nodo.isTextblock) return true;
              for (const m of nodo.textBetween(0, nodo.content.size, undefined, "\n").matchAll(DIRECCION)) {
                // La puntuación del final es de la frase, no de la dirección
                const texto = m[0].replace(/[.,;:!?)\]}'»]+$/, "");
                const desde = pos + 1 + m.index;
                marcas.push(
                  Decoration.inline(desde, desde + texto.length, {
                    class: "enlace",
                    "data-enlace": conProtocolo(texto),
                    title: "Abrir enlace",
                  }),
                );
              }
              return false;
            });
            return DecorationSet.create(estado.doc, marcas);
          },
          handleDOMEvents: {
            // Sin esto, al tocar el enlace se abre además el teclado
            mousedown: (_vista, e) => {
              if (!enlaceDe(e)) return false;
              e.preventDefault();
              return true;
            },
            click: (_vista, e) => {
              const enlace = enlaceDe(e);
              if (!enlace) return false;
              e.preventDefault();
              abrir(enlace.dataset.enlace!);
              return true;
            },
          },
        },
      }),
    ];
  },
});
