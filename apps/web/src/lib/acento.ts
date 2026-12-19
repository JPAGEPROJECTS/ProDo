"use client";
// Color de acento elegido en Ajustes (por defecto, lima). Se guarda en el equipo, como el tema.
// Los valores de cada color están en globals.css ([data-acento="…"]) para claro y oscuro.
export const ACENTOS = [
  { id: "lima", nombre: "Lima", muestra: "#d4f25a" },
  { id: "menta", nombre: "Menta", muestra: "#4fd1a5" },
  { id: "cielo", nombre: "Cielo", muestra: "#5ab8ff" },
  { id: "lavanda", nombre: "Lavanda", muestra: "#b4a2ff" },
  { id: "rosa", nombre: "Rosa", muestra: "#f472b6" },
  { id: "coral", nombre: "Coral", muestra: "#ff7a59" },
  { id: "ambar", nombre: "Ámbar", muestra: "#f5b841" },
  { id: "neutro", nombre: "Neutro", muestra: "#e9e6dc" },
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
}
