// Mini ventana: la app en una ventana angosta y siempre visible (Chrome y Edge de escritorio),
// con la API Document Picture-in-Picture. Se cierra si se cierra la pestaña que la abrió.
import { useEffect, useState } from "react";
import { esNativo } from "./plataforma";

type Pip = { requestWindow: (o: { width: number; height: number }) => Promise<Window>; window: Window | null };

const pip = () => (window as unknown as { documentPictureInPicture?: Pip }).documentPictureInPicture;

/** Si este navegador puede abrirla. Dentro de la propia mini ventana no se ofrece. */
export function useHayMiniVentana() {
  const [hay, setHay] = useState(false);
  useEffect(() => setHay(!esNativo() && !!pip() && window.self === window.top), []);
  return hay;
}

export async function abrirMiniVentana() {
  const api = pip();
  if (!api) return;
  if (api.window) return api.window.focus();
  const ventana = await api.requestWindow({ width: 340, height: 640 });
  const d = ventana.document;
  d.title = "ProDo";
  d.body.style.margin = "0";
  const marco = d.createElement("iframe");
  marco.src = location.origin + location.pathname + location.search;
  marco.title = "ProDo";
  marco.allow = "clipboard-write";
  marco.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0";
  d.body.append(marco);
}
