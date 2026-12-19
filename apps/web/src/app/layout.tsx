import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Proveedores } from "@/componentes/Proveedores";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "ProDo",
  description: "Tareas colaborativas que también puedes manejar con IA",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icono-192.png", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "ProDo", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f6f1" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0d" },
  ],
};

// Aplica el tema y el color de acento antes de pintar para evitar parpadeo. Por defecto: oscuro con lima.
const temaInicial = `(function(){try{var t=localStorage.getItem('prodo-tema')||'oscuro';var d=t==='oscuro'||(t==='sistema'&&matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');var a=localStorage.getItem('prodo-acento');if(a&&a!=='lima')document.documentElement.setAttribute('data-acento',a)}catch(e){}})()`;

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning className={inter.variable}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: temaInicial }} />
      </head>
      <body className="font-sans antialiased">
        <Proveedores>{children}</Proveedores>
      </body>
    </html>
  );
}
