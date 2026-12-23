// Genera el APK del reloj (Wear OS): pnpm apk:reloj  → entregables/ProDo-reloj.apk
// Usa apps/web/.env.apk (el mismo del APK del teléfono), Android SDK 37.2 y JDK 21.
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const raiz = resolve(import.meta.dirname, "..");
const reloj = join(raiz, "apps/wear");
const esWindows = process.platform === "win32";

if (!existsSync(join(raiz, "apps/web/.env.apk")) && !process.env.NEXT_PUBLIC_SUPABASE_URL) {
  console.error("Falta apps/web/.env.apk (NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY).");
  process.exit(1);
}

const androidHome =
  process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? join(process.env.LOCALAPPDATA ?? homedir(), "Android", "Sdk");
const jdk =
  process.env.JAVA_HOME_APK ??
  (esWindows
    ? ["C:/Program Files/Java/jdk-21.0.10", "C:/Program Files/Java/jdk-21", "C:/Program Files/Android/Android Studio/jbr"]
    : ["/usr/lib/jvm/java-21-openjdk", "/usr/lib/jvm/java-21-openjdk-amd64"]
  ).find((c) => existsSync(c));
writeFileSync(join(reloj, "local.properties"), `sdk.dir=${androidHome.replace(/\\/g, "/")}\n`);

execSync(`${esWindows ? ".\\gradlew.bat" : "./gradlew"} :app:assembleRelease --no-daemon`, {
  cwd: reloj,
  stdio: "inherit",
  env: { ...process.env, ...(jdk ? { JAVA_HOME: jdk } : {}), ANDROID_HOME: androidHome },
});

mkdirSync(join(raiz, "entregables"), { recursive: true });
const destino = join(raiz, "entregables/ProDo-reloj.apk");
copyFileSync(join(reloj, "app/build/outputs/apk/release/app-release.apk"), destino);
console.log(`\nAPK del reloj listo: ${destino}`);
