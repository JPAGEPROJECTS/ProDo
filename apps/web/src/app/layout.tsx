import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible, Inter, Literata } from "next/font/google";
import "./globals.css";
import { Proveedores } from "@/componentes/Proveedores";
import { scriptAparienciaInicial } from "@/lib/apariencia";

// Tipografías (Ajustes → Apariencia). next/font las descarga al compilar y las sirve la propia app:
// sin CDN, también en el export estático del APK. Solo se baja la que se usa.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const atkinson = Atkinson_Hyperlegible({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-atkinson",
  display: "swap",
  preload: false,
});
const literata = Literata({
  subsets: ["latin"],
  variable: "--font-literata",
  display: "swap",
  preload: false,
});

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
  // Valor inicial; al cargar se reemplaza por el --bg del tema elegido (lib/apariencia.ts)
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f6f1" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0d" },
  ],
};

// Aplica tema, acento, tamaño de texto, densidad, movimiento y fuente antes de pintar (sin parpadeo).
const aparienciaInicial = scriptAparienciaInicial();

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={`${inter.variable} ${atkinson.variable} ${literata.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: aparienciaInicial }} />
      </head>
      <body className="font-sans antialiased">
        <Proveedores>{children}</Proveedores>
      </body>
    </html>
  );
}
