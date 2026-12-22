"use client";
// Atajos del ícono de la PWA y "Compartir con ProDo" (manifest.webmanifest):
// - /?vista=hoy&nueva=1 → abre la hoja de tarea nueva.
// - /?c_titulo=…&c_texto=…&c_url=… (share_target por GET: el navegador arma la query) → crea una tarea en la Bandeja con lo compartido
//   (funciona sin conexión: se encola como cualquier otra) y la abre.
import { useEffect, useRef } from "react";
import { useAccion } from "@/lib/datos";
import { navegar } from "@/lib/ruta";
import { EVENTO_NUEVA_TAREA } from "@/lib/widgets";

const PARAMS = ["nueva", "c_titulo", "c_texto", "c_url"];
let procesada: string | null = null;

/** Quita de la URL los parámetros de entrada sin dejar una entrada en el historial. */
function limpiarUrl() {
  const p = new URLSearchParams(location.search);
  PARAMS.forEach((k) => p.delete(k));
  history.replaceState(null, "", location.pathname + (p.toString() ? `?${p}` : ""));
}

/** De lo compartido saca un título corto y el resto como notas. */
export function armarTareaCompartida(titulo: string, texto: string, url: string) {
  const lineas = texto.split(/\r?\n/).map((l) => l.trim());
  let principal = titulo.trim() || lineas.find(Boolean) || url.trim() || "Compartido";
  let resto = titulo.trim() ? texto.trim() : lineas.slice(lineas.indexOf(principal) + 1).join("\n").trim();
  // Algunas apps mandan el enlace dentro del texto: no repetirlo
  const enlace = url.trim() && !texto.includes(url.trim()) && principal !== url.trim() ? url.trim() : "";
  if (principal.length > 200) {
    resto = `${principal}\n${resto}`.trim();
    principal = `${principal.slice(0, 197).trimEnd()}…`;
  }
  const notas = [resto, enlace].filter(Boolean).join("\n");
  return { titulo: principal, notas };
}

export function EntradasExternas() {
  const accion = useAccion();
  const ref = useRef(accion);
  useEffect(() => {
    ref.current = accion;
  });

  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const clave = location.search;
    if (procesada === clave) return; // StrictMode monta dos veces
    if (p.get("nueva") === "1") {
      procesada = clave;
      limpiarUrl();
      // Después de montar la lista (sin cancelar: en StrictMode el segundo montaje ya no entra aquí)
      setTimeout(() => window.dispatchEvent(new CustomEvent(EVENTO_NUEVA_TAREA)), 0);
      return;
    }
    if (p.get("c_titulo") || p.get("c_texto") || p.get("c_url")) {
      procesada = clave;
      const { titulo, notas } = armarTareaCompartida(
        p.get("c_titulo") ?? "",
        p.get("c_texto") ?? "",
        p.get("c_url") ?? "",
      );
      limpiarUrl();
      void ref
        .current<{ id: string }>("crear_tarea", {
          titulo,
          ...(notas ? { bloques: [{ tipo: "texto", contenido: notas }] } : {}),
        })
        .then((t) => t?.id && navegar({ vista: "bandeja", tarea: t.id }, true))
        .catch((e) => console.warn("No se pudo crear la tarea compartida", e));
    }
  }, []);

  return null;
}
