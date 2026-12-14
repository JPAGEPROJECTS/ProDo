"use client";
export type Tema = "oscuro" | "claro" | "sistema";

export function leerTema(): Tema {
  return (localStorage.getItem("prodo-tema") as Tema | null) ?? "oscuro";
}

export function aplicarTema(t: Tema) {
  localStorage.setItem("prodo-tema", t);
  const oscuro =
    t === "oscuro" || (t === "sistema" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", oscuro);
}
