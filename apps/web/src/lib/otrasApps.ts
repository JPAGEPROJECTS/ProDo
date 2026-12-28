// Apps sugeridas en Ajustes. Son otros proyectos: sus APK se copian a mano a public/descargas/
// (ignorada por git) y se publican junto con la web.
import { Browser } from "@capacitor/browser";
import { baseWeb } from "./actualizacion";
import { esNativo } from "./plataforma";

function descargarApp(archivo: string) {
  const url = `${baseWeb()}/descargas/${archivo}`;
  if (esNativo()) return void Browser.open({ url });
  window.open(url, "_blank", "noopener");
}

export const abrirLexicoApp = () => descargarApp("LexicoApp.apk");
export const abrirEstante = () => descargarApp("Estante.apk");
export const abrirBetterMe = () => descargarApp("BetterMe.apk");
