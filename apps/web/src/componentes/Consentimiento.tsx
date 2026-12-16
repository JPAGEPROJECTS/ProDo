"use client";
// Pantalla de consentimiento del servidor OAuth de Supabase (lo usa Claude para conectar el MCP).
import { LogOut, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { leerConfig } from "@/lib/config";
import { ProveedorSesion, useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Login } from "./Login";

interface Detalles {
  authorization_id: string;
  redirect_uri: string;
  client: { name?: string; client_name?: string; uri?: string };
  scope: string;
}

export default function Consentimiento() {
  if (!leerConfig()) return <p className="p-6">Falta configurar Supabase.</p>;
  return (
    <ProveedorSesion>
      <Contenido />
    </ProveedorSesion>
  );
}

function Contenido() {
  const { cargando, sesion } = useSesion();
  const [detalles, setDetalles] = useState<Detalles | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id =
    typeof window !== "undefined"
      ? new URLSearchParams(location.search).get("authorization_id")
      : null;

  useEffect(() => {
    if (!sesion || !id) return;
    supabase()
      .auth.oauth.getAuthorizationDetails(id)
      .then(({ data, error }) => {
        if (error) return setError(error.message);
        if (data && "redirect_url" in data) location.href = data.redirect_url;
        else setDetalles(data as unknown as Detalles);
      });
  }, [sesion, id]);

  if (cargando) return <p className="p-6 text-muted">Cargando…</p>;
  if (!sesion) return <Login />;
  if (!id) return <p className="p-6">Falta authorization_id.</p>;

  // Cierra la sesión solo en este navegador y muestra el login; la solicitud sigue en la URL
  async function usarOtraCuenta() {
    setDetalles(null);
    setError(null);
    await supabase().auth.signOut({ scope: "local" });
  }

  async function decidir(aprobar: boolean) {
    const api = supabase().auth.oauth;
    const { data, error } = aprobar
      ? await api.approveAuthorization(id!, { skipBrowserRedirect: true })
      : await api.denyAuthorization(id!, { skipBrowserRedirect: true });
    if (error) return setError(error.message);
    if (data?.redirect_url) location.href = data.redirect_url;
  }

  const cliente = detalles?.client.name ?? detalles?.client.client_name ?? "Una aplicación";
  return (
    <main
      className="flex min-h-dvh items-center justify-center p-6"
      style={{ paddingTop: "max(24px, env(safe-area-inset-top))", paddingBottom: "max(24px, env(safe-area-inset-bottom))" }}
    >
      <div className="w-full max-w-sm rounded-[20px] border border-line bg-surface p-6">
        <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-accent-soft text-accent-text">
          <ShieldCheck size={24} strokeWidth={1.8} />
        </div>
        {error && <p className="mb-3 text-sm text-danger">{error}</p>}
        {!detalles && !error && <p className="text-muted">Cargando solicitud…</p>}
        {detalles && (
          <>
            <h1 className="text-xl font-semibold tracking-[-0.015em]">{cliente} quiere conectarse a tu ProDo</h1>
            <p className="mt-2 text-sm text-text-2">
              Podrá ver, crear y editar tus tareas y grupos con tus mismos permisos, como{" "}
              <b>{sesion.user.email}</b>.
            </p>
            <p className="mt-2 text-xs break-all text-muted">Volverá a: {detalles.redirect_uri}</p>
            <button
              className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-accent-text"
              onClick={usarOtraCuenta}
            >
              <LogOut size={16} strokeWidth={1.8} aria-hidden />
              Usar otra cuenta de ProDo
            </button>
            <div className="mt-5 flex gap-2">
              <button className="boton-suave flex-1" onClick={() => decidir(false)}>
                Rechazar
              </button>
              <button className="boton-primario flex-1" onClick={() => decidir(true)}>
                Permitir
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
