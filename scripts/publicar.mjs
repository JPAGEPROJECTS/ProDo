// Publica todo de una vez: pnpm publicar
//
// 1. Compila los APK del teléfono y del reloj (entregables/ y apps/web/public/descargas/).
// 2. Despliega la web en Vercel (producción), que incluye el APK nuevo para el botón del login.
//
// El token de Vercel se lee de VERCEL_TOKEN o de SECRETOS.md (ignorado por git y por Vercel).
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const raiz = resolve(import.meta.dirname, "..");

function correr(cmd, opciones = {}) {
  console.log(`\n> ${cmd.replace(/vcp_[A-Za-z0-9]+/g, "vcp_***")}`);
  execSync(cmd, { cwd: raiz, stdio: "inherit", ...opciones });
}

let token = process.env.VERCEL_TOKEN;
const secretos = join(raiz, "SECRETOS.md");
if (!token && existsSync(secretos)) token = readFileSync(secretos, "utf8").match(/vcp_[A-Za-z0-9]+/)?.[0];
if (!token) {
  console.error("Falta el token de Vercel (VERCEL_TOKEN o SECRETOS.md).");
  process.exit(1);
}

correr("pnpm --filter @prodo/web build:apk");
correr("pnpm apk:reloj");
correr(`npx -y vercel@latest deploy --prod --yes --token ${token}`);
console.log("\n✅ Publicado: web + APK en https://prodo-one.vercel.app/descargas/ProDo.apk");
