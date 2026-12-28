// Compila ProDo.exe (WinForms + WebView2) con el csc.exe que trae Windows: pnpm exe
// Deja el exe en entregables/ y en apps/web/public/descargas/ (se publica con la web).
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const VERSION_WEBVIEW2 = "1.0.4443.33";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "../..");
const cache = join(aqui, ".cache");
const paquete = join(cache, `webview2-${VERSION_WEBVIEW2}`);
const windows = process.env.SystemRoot ?? "C:\\Windows";
const csc = join(windows, "Microsoft.NET/Framework64/v4.0.30319/csc.exe");

if (process.platform !== "win32" || !existsSync(csc)) {
  console.error("ProDo.exe solo se puede compilar en Windows con .NET Framework 4.");
  process.exit(1);
}

const nucleo = join(paquete, "lib/net462/Microsoft.Web.WebView2.Core.dll");
const winforms = join(paquete, "lib/net462/Microsoft.Web.WebView2.WinForms.dll");
const cargador = join(paquete, "runtimes/win-x64/native/WebView2Loader.dll");

if (![nucleo, winforms, cargador].every(existsSync)) {
  console.log(`Descargando Microsoft.Web.WebView2 ${VERSION_WEBVIEW2} de nuget.org...`);
  const id = "microsoft.web.webview2";
  const url = `https://api.nuget.org/v3-flatcontainer/${id}/${VERSION_WEBVIEW2}/${id}.${VERSION_WEBVIEW2}.nupkg`;
  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error(`nuget.org respondió ${respuesta.status}`);
  mkdirSync(paquete, { recursive: true });
  const zip = join(cache, `webview2-${VERSION_WEBVIEW2}.zip`);
  writeFileSync(zip, Buffer.from(await respuesta.arrayBuffer()));
  // El tar de Windows abre zip (el de Git Bash no)
  execFileSync(join(windows, "System32/tar.exe"), ["-xf", zip, "-C", paquete], { stdio: "inherit" });
}

mkdirSync(cache, { recursive: true });
const icono = join(cache, "prodo.ico");
execFileSync(
  "powershell.exe",
  ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(aqui, "icono.ps1"),
    "-Origen", join(raiz, "apps/web/public/icono-512.png"), "-Destino", icono],
  { stdio: "inherit" },
);

const destino = join(raiz, "entregables/ProDo.exe");
mkdirSync(dirname(destino), { recursive: true });
execFileSync(
  csc,
  [
    "/nologo", "/utf8output", "/codepage:65001", "/target:winexe", "/platform:x64", "/optimize+",
    `/out:${destino}`,
    `/win32icon:${icono}`,
    `/win32manifest:${join(aqui, "app.manifest")}`,
    "/r:System.dll", "/r:System.Core.dll", "/r:System.Drawing.dll", "/r:System.Windows.Forms.dll",
    `/r:${nucleo}`, `/r:${winforms}`,
    `/resource:${nucleo},Microsoft.Web.WebView2.Core.dll`,
    `/resource:${winforms},Microsoft.Web.WebView2.WinForms.dll`,
    `/resource:${cargador},WebView2Loader.dll`,
    join(aqui, "ProDo.cs"),
  ],
  { stdio: "inherit" },
);

const descargas = join(raiz, "apps/web/public/descargas");
mkdirSync(descargas, { recursive: true });
copyFileSync(destino, join(descargas, "ProDo.exe"));
console.log(`\nEXE listo: ${destino} (${Math.round(statSync(destino).size / 1024)} KB) y copiado a public/descargas`);
