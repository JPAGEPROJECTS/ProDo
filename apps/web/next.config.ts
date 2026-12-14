import type { NextConfig } from "next";

// BUILD_ESTATICO=1 genera una exportación estática (carpeta out/) para empaquetar el APK con Capacitor.
// En ese modo no hay rutas de servidor: el chat llama a /api/chat del despliegue en Vercel (NEXT_PUBLIC_API_URL).
const estatico = process.env.BUILD_ESTATICO === "1";

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@prodo/core", "@prodo/mcp"],
  images: { unoptimized: true },
  ...(estatico
    ? {
        output: "export",
        // Solo páginas .tsx: las rutas de API (route.ts) quedan fuera del build estático
        pageExtensions: ["tsx"],
        trailingSlash: true,
      }
    : {
        async redirects() {
          // Las notificaciones usan /tareas/<id> y /grupos/<id>; la app es una sola página
          return [
            { source: "/tareas/:id", destination: "/?tarea=:id", permanent: false },
            { source: "/grupos/:id", destination: "/?grupo=:id", permanent: false },
          ];
        },
        async headers() {
          return [
            {
              // El APK (origen https://localhost) consulta version.json para avisar de actualizaciones
              source: "/descargas/:archivo*",
              headers: [
                { key: "Access-Control-Allow-Origin", value: "*" },
                { key: "Cache-Control", value: "no-cache, must-revalidate" },
              ],
            },
            {
              source: "/sw.js",
              headers: [
                { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
                { key: "Service-Worker-Allowed", value: "/" },
              ],
            },
          ];
        },
      }),
};

export default config;
