"use client";
import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { asegurarPerfil, type Contexto } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { useAparienciaEnPerfil } from "./aparienciaPerfil";
import { esErrorDeRed, limpiarDatosLocales, sesionGuardada } from "./sinConexion";
import { supabase } from "./supabase";
import { limpiarWidgets } from "./widgetsPlugin";

interface EstadoSesion {
  cargando: boolean;
  sesion: Session | null;
  /** Llegó desde el enlace de "Olvidaste tu contraseña": falta poner la nueva. */
  recuperando: boolean;
}

const Ctx = createContext<EstadoSesion>({ cargando: true, sesion: null, recuperando: false });

// Se guarda en sessionStorage para que recargar la página no salte la pantalla de contraseña nueva
const CLAVE_RECUPERANDO = "prodo-recuperando";
const avisos = new Set<(v: boolean) => void>();

function leerRecuperando(): boolean {
  try {
    return sessionStorage.getItem(CLAVE_RECUPERANDO) === "1";
  } catch {
    return false;
  }
}

function fijarRecuperando(v: boolean) {
  try {
    if (v) sessionStorage.setItem(CLAVE_RECUPERANDO, "1");
    else sessionStorage.removeItem(CLAVE_RECUPERANDO);
  } catch {}
  avisos.forEach((f) => f(v));
}

/** Cierra la pantalla de contraseña nueva (ya se cambió o la persona la saltó). */
export function terminarRecuperacion() {
  fijarRecuperando(false);
}

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Omit<EstadoSesion, "recuperando">>({
    cargando: true,
    sesion: null,
  });
  const [recuperando, setRecuperando] = useState(leerRecuperando);
  const qc = useQueryClient();
  useEffect(() => {
    avisos.add(setRecuperando);
    return () => {
      avisos.delete(setRecuperando);
    };
  }, []);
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
      if (evento === "SIGNED_OUT") {
        limpiarDatosLocales(qc);
        limpiarWidgets();
        fijarRecuperando(false);
      }
      if (evento === "PASSWORD_RECOVERY") fijarRecuperando(true);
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
  useAparienciaEnPerfil(estado.sesion?.user, qc);
  return (
    <Ctx.Provider value={{ ...estado, recuperando: recuperando && Boolean(estado.sesion) }}>
      {children}
    </Ctx.Provider>
  );
}

export const useSesion = () => useContext(Ctx);

/** Contexto para ejecutar acciones del núcleo desde la UI. */
export function useCtx(): Contexto {
  const { sesion } = useSesion();
  return { supabase: supabase(), usuarioId: sesion?.user.id ?? "", origen: "ui" };
}
