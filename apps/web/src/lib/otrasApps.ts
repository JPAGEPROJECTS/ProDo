// Apps sugeridas en Ajustes. LexicoApp es otro proyecto: su APK se copia a mano a public/descargas/
// (ignorada por git) y se publica junto con la web.
import { Browser } from "@capacitor/browser";
import { baseWeb } from "./actualizacion";
import { esNativo } from "./plataforma";

export function abrirLexicoApp() {
  const url = `${baseWeb()}/descargas/LexicoApp.apk`;
  if (esNativo()) return void Browser.open({ url });
  window.open(url, "_blank", "noopener");
}
