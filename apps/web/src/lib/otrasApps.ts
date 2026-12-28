// Apps sugeridas en Ajustes. La lista sale del catálogo público (descargas/apps.json), así que una app
// nueva aparece sin tocar ProDo. Ver C:/JPROJECTS/ESTANDAR_APK.md.
import { useEffect, useState } from "react";
import { Browser } from "@capacitor/browser";
import { baseWeb } from "./actualizacion";
import { esNativo } from "./plataforma";

export type OtraApp = { id: string; name: string; description: string; file: string };

const CACHE = "otras-apps";

function leer(): OtraApp[] {
  try {
    return JSON.parse(localStorage.getItem(CACHE) ?? "[]");
  } catch {
    return [];
  }
}

export function useOtrasApps() {
  const [apps, setApps] = useState<OtraApp[]>([]);
  useEffect(() => {
    setApps(leer());
    fetch(`${baseWeb()}/descargas/apps.json`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((r: { apps: OtraApp[] }) => {
        const otras = r.apps.filter((a) => a.file !== "ProDo.apk");
        localStorage.setItem(CACHE, JSON.stringify(otras));
        setApps(otras);
      })
      .catch(() => {});
  }, []);
  return apps;
}

export function descargarApp(archivo: string) {
  const url = `${baseWeb()}/descargas/${encodeURIComponent(archivo)}`;
  if (esNativo()) return void Browser.open({ url });
  window.open(url, "_blank", "noopener");
}
