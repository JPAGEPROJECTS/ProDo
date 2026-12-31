"use client";
import { avisarApariencia } from "./apariencia";

// Color de acento elegido en Ajustes → Apariencia (por defecto, lima). `tinta` = color legible sobre la muestra. Se guarda en el equipo, como el tema.
// Los valores de cada color están en globals.css ([data-acento="…"]) para claro y oscuro.
export const ACENTOS = [
  { id: "lima", nombre: "Lima", muestra: "#d4f25a", tinta: "#16180b" },
  { id: "menta", nombre: "Menta", muestra: "#4fd1a5", tinta: "#08140f" },
  { id: "cielo", nombre: "Cielo", muestra: "#5ab8ff", tinta: "#06121c" },
  { id: "lavanda", nombre: "Lavanda", muestra: "#b4a2ff", tinta: "#120d24" },
  { id: "rosa", nombre: "Rosa", muestra: "#f472b6", tinta: "#1f0714" },
  { id: "coral", nombre: "Coral", muestra: "#ff7a59", tinta: "#1f0a04" },
  { id: "ambar", nombre: "Ámbar", muestra: "#f5b841", tinta: "#1c1303" },
  { id: "neutro", nombre: "Neutro", muestra: "#e9e6dc", tinta: "#0b0b0d" },
] as const;

export type Acento = (typeof ACENTOS)[number]["id"];

const CLAVE = "prodo-acento";

export function leerAcento(): Acento {
  const v = localStorage.getItem(CLAVE);
  return ACENTOS.some((a) => a.id === v) ? (v as Acento) : "lima";
}

export function aplicarAcento(a: Acento) {
  localStorage.setItem(CLAVE, a);
  if (a === "lima") document.documentElement.removeAttribute("data-acento");
  else document.documentElement.setAttribute("data-acento", a);
  avisarApariencia();
}
