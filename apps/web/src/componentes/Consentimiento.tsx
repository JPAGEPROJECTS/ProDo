"use client";
// Pantalla de consentimiento del servidor OAuth de Supabase (lo usa Claude para conectar el MCP).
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

  if (cargando) return <p className="p-6 text-zinc-500">Cargando…</p>;
  if (!sesion) return <Login />;
  if (!id) return <p className="p-6">Falta authorization_id.</p>;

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
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 p-6 dark:border-zinc-800">
        <div className="mb-3 text-4xl">🔐</div>
        {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
        {!detalles && !error && <p className="text-zinc-500">Cargando solicitud…</p>}
        {detalles && (
          <>
            <h1 className="text-xl font-bold">{cliente} quiere conectarse a tu ProDo</h1>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              Podrá ver, crear y editar tus tareas y grupos con tus mismos permisos, como{" "}
              <b>{sesion.user.email}</b>.
            </p>
            <p className="mt-2 text-xs text-zinc-500">Volverá a: {detalles.redirect_uri}</p>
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
