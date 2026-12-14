"use client";
import { App as AppNativa } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { useEffect, useState } from "react";
import { esNativo, URL_RETORNO_NATIVO } from "@/lib/plataforma";
import { supabase } from "@/lib/supabase";
import { ConfigServidor } from "./ConfigServidor";

export function Login() {
  const [correo, setCorreo] = useState("");
  const [codigo, setCodigo] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [config, setConfig] = useState(false);

  // En el APK, Google vuelve a la app por el esquema com.prodo.app://login?code=...
  useEffect(() => {
    if (!esNativo()) return;
    const sub = AppNativa.addListener("appUrlOpen", async ({ url }) => {
      if (!url.startsWith(URL_RETORNO_NATIVO)) return;
      const code = new URL(url).searchParams.get("code");
      await Browser.close().catch(() => {});
      if (code) {
        const { error } = await supabase().auth.exchangeCodeForSession(code);
        if (error) setError(error.message);
      }
    });
    return () => {
      sub.then((s) => s.remove());
    };
  }, []);

  async function conGoogle() {
    setError(null);
    if (esNativo()) {
      const { data, error } = await supabase().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: URL_RETORNO_NATIVO, skipBrowserRedirect: true },
      });
      if (error) return setError(error.message);
      await Browser.open({ url: data.url });
    } else {
      const { error } = await supabase().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: location.origin + location.pathname + location.search },
      });
      if (error) setError(error.message);
    }
  }

  async function enviarEnlace(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    const { error } = await supabase().auth.signInWithOtp({
      email: correo.trim(),
      options: {
        // En el APK el enlace del correo vuelve directo a la app (com.prodo.app://login?code=...)
        emailRedirectTo: esNativo()
          ? URL_RETORNO_NATIVO
          : location.origin + location.pathname + location.search,
      },
    });
    setOcupado(false);
    if (error) setError(error.message);
    else setEnviado(true);
  }

  async function verificarCodigo(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    const { error } = await supabase().auth.verifyOtp({
      email: correo.trim(),
      token: codigo.trim(),
      type: "email",
    });
    setOcupado(false);
    if (error) setError("Código inválido o vencido.");
  }

  if (config) return <ConfigServidor />;

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mb-2 text-5xl">✅</div>
          <h1 className="text-3xl font-bold">ProDo</h1>
          <p className="text-zinc-500">Tareas en equipo, también con IA</p>
        </div>

        <button
          className="boton-suave w-full border border-zinc-300 dark:border-zinc-700"
          onClick={conGoogle}
        >
          <span className="font-bold text-blue-600">G</span> Continuar con Google
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-zinc-400">
          <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" /> o con tu correo
          <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
        </div>

        {!enviado ? (
          <form onSubmit={enviarEnlace} className="flex flex-col gap-3">
            <input
              className="campo"
              type="email"
              required
              autoComplete="email"
              placeholder="tu@correo.com"
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
            />
            <button className="boton-primario" disabled={ocupado}>
              {ocupado ? "Enviando…" : "Enviarme un enlace mágico"}
            </button>
          </form>
        ) : (
          <form onSubmit={verificarCodigo} className="flex flex-col gap-3">
            <p className="text-sm">
              Te enviamos un correo a <b>{correo}</b>. Ábrelo en este dispositivo y toca el enlace:
              te trae de vuelta a ProDo. Si el correo trae un código, escríbelo aquí.
            </p>
            <input
              className="campo text-center tracking-[0.5em]"
              inputMode="numeric"
              maxLength={10}
              placeholder="123456"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
            />
            <button className="boton-primario" disabled={ocupado || codigo.length < 6}>
              Entrar con el código
            </button>
            <button
              type="button"
              className="text-sm text-zinc-500 underline"
              onClick={() => setEnviado(false)}
            >
              Usar otro correo
            </button>
          </form>
        )}
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        {esNativo() && (
          <button
            className="mt-8 w-full text-xs text-zinc-400 underline"
            onClick={() => setConfig(true)}
          >
            Cambiar servidor
          </button>
        )}
      </div>
    </main>
  );
}
