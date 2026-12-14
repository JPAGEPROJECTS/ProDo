"use client";
import dynamic from "next/dynamic";

// Toda la app corre en el cliente (sirve igual para Vercel y para el APK estático)
const App = dynamic(() => import("@/componentes/App"), { ssr: false });

export default function Pagina() {
  return <App />;
}
