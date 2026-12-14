"use client";
import dynamic from "next/dynamic";

// Pantalla de consentimiento OAuth: la abre Supabase Auth cuando Claude pide conectar la cuenta
const Consentimiento = dynamic(() => import("@/componentes/Consentimiento"), { ssr: false });

export default function Pagina() {
  return <Consentimiento />;
}
