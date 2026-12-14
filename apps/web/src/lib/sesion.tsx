"use client";
import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { asegurarPerfil, type Contexto } from "@prodo/core";
import { supabase } from "./supabase";

interface EstadoSesion {
  cargando: boolean;
  sesion: Session | null;
}

const Ctx = createContext<EstadoSesion>({ cargando: true, sesion: null });

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoSesion>({ cargando: true, sesion: null });
  useEffect(() => {
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => setEstado({ cargando: false, sesion: data.session }));
    const { data } = sb.auth.onAuthStateChange((_e, sesion) => {
      setEstado({ cargando: false, sesion });
      // Realtime usa el JWT vigente para aplicar RLS a los cambios que recibe
      if (sesion) {
        sb.realtime.setAuth(sesion.access_token);
        // Primera vez en ProDo: crea su fila en perfiles
        asegurarPerfil(sb, sesion.user).catch(() => {});
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return <Ctx.Provider value={estado}>{children}</Ctx.Provider>;
}

export const useSesion = () => useContext(Ctx);

/** Contexto para ejecutar acciones del núcleo desde la UI. */
export function useCtx(): Contexto {
  const { sesion } = useSesion();
  return { supabase: supabase(), usuarioId: sesion?.user.id ?? "", origen: "ui" };
}
