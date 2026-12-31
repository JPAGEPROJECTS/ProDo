"use client";
// Copia de tema y acento en perfiles.apariencia para clientes externos (widget de iPhone).
// localStorage sigue mandando en cada equipo: lo del perfil nunca se aplica aquí.
import { asegurarPerfil, miPerfil, type Contexto } from "@prodo/core";
import { onlineManager, type QueryClient } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { useEffect } from "react";
import { leerAcento } from "./acento";
import { EVENTO_APARIENCIA, leerApariencia } from "./apariencia";
import { ejecutarConRespaldo } from "./sinConexion";
import { supabase } from "./supabase";

/** Espera antes de enviar: al recorrer opciones con las flechas solo viaja la última. */
const ESPERA_MS = 600;

function aparienciaLocal() {
  const a = leerApariencia();
  return { tema: a.tema, tema_claro: a.temaClaro, tema_oscuro: a.temaOscuro, acento: leerAcento() };
}

export function useAparienciaEnPerfil(usuario: User | undefined, qc: QueryClient) {
  const uid = usuario?.id;
  useEffect(() => {
    if (!usuario || !uid) return;
    const ctx: Contexto = { supabase: supabase(), usuarioId: uid, origen: "ui" };
    // Lo que ya había: cambiar texto o densidad no debe subir el tema de este equipo
    let anterior = JSON.stringify(aparienciaLocal());
    let reloj: ReturnType<typeof setTimeout> | undefined;
    let envio: Promise<unknown> = Promise.resolve();

    // En serie, para que gane el último cambio. Un fallo no afecta a lo que se ve.
    const enviar = () => {
      clearTimeout(reloj);
      reloj = undefined;
      envio = envio
        .then(() =>
          ejecutarConRespaldo("actualizar_perfil", { cambios: { apariencia: aparienciaLocal() } }, ctx, qc),
        )
        .catch((e) => console.warn("No se pudo guardar la apariencia en el perfil", e));
    };
    const alCambiar = () => {
      const actual = JSON.stringify(aparienciaLocal());
      if (actual === anterior) return;
      anterior = actual;
      clearTimeout(reloj);
      reloj = setTimeout(enviar, ESPERA_MS);
    };
    const alOcultar = () => {
      if (reloj && document.visibilityState === "hidden") enviar();
    };

    // Perfil sin apariencia: se sube una vez. Si la columna no existe, llega undefined y no se hace nada.
    let revisado = false;
    const subirSiFalta = () => {
      if (revisado || !onlineManager.isOnline()) return;
      revisado = true;
      asegurarPerfil(ctx.supabase, usuario)
        .then(() => miPerfil(ctx.supabase, uid))
        .then((p) => {
          if (p && p.apariencia === null) enviar();
        })
        .catch(() => {
          revisado = false;
        });
    };

    subirSiFalta();
    const quitarRed = onlineManager.subscribe(subirSiFalta);
    window.addEventListener(EVENTO_APARIENCIA, alCambiar);
    document.addEventListener("visibilitychange", alOcultar);
    return () => {
      // Al cerrar sesión se descarta lo que aún no se envió
      clearTimeout(reloj);
      quitarRed();
      window.removeEventListener(EVENTO_APARIENCIA, alCambiar);
      document.removeEventListener("visibilitychange", alOcultar);
    };
    // Solo al cambiar de persona: renovar el token entrega otro objeto `usuario`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, qc]);
}
