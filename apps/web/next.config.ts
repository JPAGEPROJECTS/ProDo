import type { NextConfig } from "next";

// BUILD_ESTATICO=1 genera una exportación estática (carpeta out/) para empaquetar el APK con Capacitor.
// En ese modo no hay rutas de servidor: el chat llama a /api/chat del despliegue en Vercel (NEXT_PUBLIC_API_URL).
const estatico = process.env.BUILD_ESTATICO === "1";

// Luna es una web estática en public/luna: política estricta porque guarda datos de salud.
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const cabecerasLuna = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      `connect-src 'self' ${supabase ? new URL(supabase).origin : ""}`.trim(),
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Content-Type-Options", value: "nosniff" },
];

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
        async rewrites() {
          return [{ source: "/luna", destination: "/luna/index.html" }];
        },
        async headers() {
          return [
            { source: "/luna", headers: cabecerasLuna },
            { source: "/luna/:archivo*", headers: cabecerasLuna },
            {
              source: "/luna/sw.js",
              headers: [
                { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
                { key: "Service-Worker-Allowed", value: "/luna" },
              ],
            },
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
