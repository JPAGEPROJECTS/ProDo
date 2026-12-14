"use client";
import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { asegurarPerfil, type Contexto } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { esErrorDeRed, limpiarDatosLocales, sesionGuardada } from "./sinConexion";
import { supabase } from "./supabase";

interface EstadoSesion {
  cargando: boolean;
  sesion: Session | null;
}

const Ctx = createContext<EstadoSesion>({ cargando: true, sesion: null });

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoSesion>({ cargando: true, sesion: null });
  const qc = useQueryClient();
  useEffect(() => {
    const sb = supabase();
    sb.auth.getSession().then(({ data, error }) => {
      // Sin red y con el token vencido, Supabase no puede renovarlo: se sigue con la sesión guardada
      // (las escrituras se encolan) y se renueva sola al volver la conexión.
      const sesion =
        data.session ?? (error && esErrorDeRed(error) ? sesionGuardada<Session>() : null);
      setEstado({ cargando: false, sesion });
    });
    const { data } = sb.auth.onAuthStateChange((evento, sesion) => {
      if (evento === "INITIAL_SESSION" && !sesion) return; // lo resuelve getSession
      if (evento === "SIGNED_OUT") limpiarDatosLocales(qc);
      setEstado({ cargando: false, sesion });
      // Realtime usa el JWT vigente para aplicar RLS a los cambios que recibe
      if (sesion) {
        sb.realtime.setAuth(sesion.access_token);
        // Primera vez en ProDo: crea su fila en perfiles
        asegurarPerfil(sb, sesion.user).catch(() => {});
      }
    });
    return () => data.subscription.unsubscribe();
  }, [qc]);
  return <Ctx.Provider value={estado}>{children}</Ctx.Provider>;
}

export const useSesion = () => useContext(Ctx);

/** Contexto para ejecutar acciones del núcleo desde la UI. */
export function useCtx(): Contexto {
  const { sesion } = useSesion();
  return { supabase: supabase(), usuarioId: sesion?.user.id ?? "", origen: "ui" };
}
