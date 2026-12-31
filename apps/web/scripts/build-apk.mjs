// Genera el APK de Android con Capacitor: pnpm apk  (o pnpm --filter @prodo/web build:apk)
//
// 1. Exporta la web como sitio estático (carpeta out/), sin las rutas de API.
// 2. Crea/sincroniza el proyecto Android (carpeta android/).
// 3. Compila con Gradle y deja el APK en entregables/ProDo.apk (raíz del monorepo).
//
// Variables: si existe apps/web/.env.apk se usan sus NEXT_PUBLIC_* (Supabase de producción, URL de la web).
// Si no, el APK pide la URL y la clave de Supabase la primera vez que se abre.
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import sharp from "sharp";

const web = resolve(import.meta.dirname, "..");
const raiz = resolve(web, "../..");
const esWindows = process.platform === "win32";

function correr(cmd, opciones = {}) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { cwd: web, stdio: "inherit", ...opciones });
}

// ---------- Variables del APK ----------
const envApk = {};
const archivoEnv = join(web, ".env.apk");
if (existsSync(archivoEnv)) {
  for (const linea of readFileSync(archivoEnv, "utf8").split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) envApk[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
// Versión = fecha de compilación en UTC (AAAAMMDDhhmm). La app la compara con /descargas/version.json.
const version = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
const envBuild = {
  ...process.env,
  NEXT_PUBLIC_VERSION_APP: version,
  BUILD_ESTATICO: "1",
  // Vacías a propósito (no usar las de .env.local, que apuntan a 127.0.0.1)
  NEXT_PUBLIC_SUPABASE_URL: envApk.NEXT_PUBLIC_SUPABASE_URL ?? "",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: envApk.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  NEXT_PUBLIC_API_URL: envApk.NEXT_PUBLIC_API_URL ?? "",
  NEXT_PUBLIC_VAPID_PUBLIC: envApk.NEXT_PUBLIC_VAPID_PUBLIC ?? "",
};

// ---------- 1. Exportación estática ----------
correr("npx next build", { env: envBuild });
// El APK publicado para descargar (public/descargas) no debe ir dentro del propio APK
rmSync(join(web, "out/descargas"), { recursive: true, force: true });
// La web de Luna solo vive en Vercel
rmSync(join(web, "out/luna"), { recursive: true, force: true });

// ---------- 2. Proyecto Android ----------
if (!existsSync(join(web, "android"))) correr("npx cap add android");
correr("npx cap sync android");

// Volver a la app después de iniciar sesión con Google (com.prodo.app://login) y abrirla desde los widgets (com.prodo.app://abrir)
const manifiesto = join(web, "android/app/src/main/AndroidManifest.xml");
let xml = readFileSync(manifiesto, "utf8");
if (!xml.includes('android:scheme="com.prodo.app"')) {
  xml = xml.replace(
    /(<intent-filter>\s*<action android:name="android.intent.action.MAIN" \/>[\s\S]*?<\/intent-filter>)/,
    `$1

            <intent-filter android:autoVerify="false">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="com.prodo.app" android:host="login" />
                <data android:scheme="com.prodo.app" android:host="abrir" />
            </intent-filter>`,
  );
  writeFileSync(manifiesto, xml);
}

// Íconos del lanzador
const icono = join(web, "recursos/icono.png");
const densidades = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [d, px] of Object.entries(densidades)) {
  const carpeta = join(web, `android/app/src/main/res/mipmap-${d}`);
  mkdirSync(carpeta, { recursive: true });
  await sharp(icono).resize(px, px).png().toFile(join(carpeta, "ic_launcher.png"));
  const r = Math.round(px / 2);
  const circulo = Buffer.from(`<svg width="${px}" height="${px}"><circle cx="${r}" cy="${r}" r="${r}"/></svg>`);
  await sharp(icono)
    .resize(px, px)
    .composite([{ input: circulo, blend: "dest-in" }])
    .png()
    .toFile(join(carpeta, "ic_launcher_round.png"));
  // Primer plano del ícono adaptable (108dp con margen de seguridad)
  const fg = Math.round(px * 2.25);
  await sharp(icono)
    .resize(Math.round(fg * 0.75), Math.round(fg * 0.75))
    .extend({
      top: Math.round(fg * 0.125),
      bottom: fg - Math.round(fg * 0.75) - Math.round(fg * 0.125),
      left: Math.round(fg * 0.125),
      right: fg - Math.round(fg * 0.75) - Math.round(fg * 0.125),
      background: "#4f46e5",
    })
    .png()
    .toFile(join(carpeta, "ic_launcher_foreground.png"));
}
const fondo = join(web, "android/app/src/main/res/values/ic_launcher_background.xml");
if (existsSync(fondo)) {
  writeFileSync(
    fondo,
    readFileSync(fondo, "utf8").replace(/#[0-9A-Fa-f]{6}/, "#4F46E5"),
  );
}

// ---------- 3. Gradle ----------
const javaHome = process.env.JAVA_HOME_APK ?? buscarJdk();
const androidHome =
  process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? join(process.env.LOCALAPPDATA ?? homedir(), "Android", "Sdk");
writeFileSync(join(web, "android/local.properties"), `sdk.dir=${androidHome.replace(/\\/g, "/")}\n`);

correr(`${esWindows ? ".\\gradlew.bat" : "./gradlew"} assembleDebug --no-daemon`, {
  cwd: join(web, "android"),
  env: { ...process.env, ...(javaHome ? { JAVA_HOME: javaHome } : {}), ANDROID_HOME: androidHome },
});

const apk = join(web, "android/app/build/outputs/apk/debug/app-debug.apk");
mkdirSync(join(raiz, "entregables"), { recursive: true });
const destino = join(raiz, "entregables", "ProDo.apk");
copyFileSync(apk, destino);
// Copia para la web: https://prodo-one.vercel.app/descargas/ProDo.apk (botón del login)
mkdirSync(join(web, "public/descargas"), { recursive: true });
copyFileSync(apk, join(web, "public/descargas/ProDo.apk"));
writeFileSync(join(web, "public/descargas/version.json"), JSON.stringify({ version }) + "\n");
console.log(`\n✅ APK listo: ${destino} (y en public/descargas para la web)`);

function buscarJdk() {
  // Capacitor 9 necesita JDK 21
  const candidatos = esWindows
    ? ["C:/Program Files/Java/jdk-21.0.10", "C:/Program Files/Java/jdk-21", "C:/Program Files/Android/Android Studio/jbr"]
    : ["/usr/lib/jvm/java-21-openjdk", "/usr/lib/jvm/java-21-openjdk-amd64"];
  return candidatos.find((c) => existsSync(c));
}
