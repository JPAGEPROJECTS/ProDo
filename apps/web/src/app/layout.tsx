import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Proveedores } from "@/componentes/Proveedores";

export const metadata: Metadata = {
  title: "ProDo",
  description: "Tareas colaborativas que también puedes manejar con IA",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icono-192.png", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "ProDo", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
};

// Aplica el modo oscuro antes de pintar para evitar parpadeo
const temaInicial = `(function(){try{var t=localStorage.getItem('prodo-tema');var d=t?t==='oscuro':matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark')}catch(e){}})()`;

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: temaInicial }} />
      </head>
      <body className="bg-white text-zinc-900 antialiased dark:bg-zinc-950 dark:text-zinc-100">
        <Proveedores>{children}</Proveedores>
      </body>
    </html>
  );
}
