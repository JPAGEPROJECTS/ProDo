"use client";
import { App as AppNativa } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Download, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { esNativo, URL_RETORNO_NATIVO } from "@/lib/plataforma";
import { supabase } from "@/lib/supabase";
import { ConfigServidor } from "./ConfigServidor";
import { Logo } from "./ui";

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
    <main
      className="flex min-h-dvh items-center justify-center p-6"
      style={{ paddingTop: "max(24px, env(safe-area-inset-top))", paddingBottom: "max(24px, env(safe-area-inset-bottom))" }}
    >
      <div className="w-full max-w-sm">
        <div className="mb-10">
          <Logo tam={48} />
          <h1 className="titulo-display mt-6 text-[40px] leading-none">ProDo</h1>
          <p className="mt-2 text-[15px] text-muted">Tareas en equipo, también con IA.</p>
        </div>

        <button className="boton-suave h-[50px] w-full border border-line-2" onClick={conGoogle}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
            <path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6a5.1 5.1 0 0 1-2.2 3.3v2.8h3.6c2.1-1.9 3.2-4.8 3.2-8.2z" />
            <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.9A11 11 0 0 0 12 23z" />
            <path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7H2.1a11 11 0 0 0 0 9.9l3.7-2.8z" />
            <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.6l3.2-3.2A11 11 0 0 0 2.1 7l3.7 2.9C6.7 7.3 9.1 5.4 12 5.4z" />
          </svg>
          Continuar con Google
        </button>

        <div className="etiqueta-seccion my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-line" /> o con tu correo
          <div className="h-px flex-1 bg-line" />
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
            <button className="boton-primario h-[50px]" disabled={ocupado}>
              <Mail size={18} strokeWidth={2} />
              {ocupado ? "Enviando…" : "Enviarme un enlace mágico"}
            </button>
          </form>
        ) : (
          <form onSubmit={verificarCodigo} className="flex flex-col gap-3">
            <p className="text-sm leading-relaxed text-text-2">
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
            <button className="boton-primario h-[50px]" disabled={ocupado || codigo.length < 6}>
              Entrar con el código
            </button>
            <button
              type="button"
              className="min-h-11 text-sm text-muted underline"
              onClick={() => setEnviado(false)}
            >
              Usar otro correo
            </button>
          </form>
        )}
        {error && <p className="mt-3 text-sm text-danger">{error}</p>}

        {!esNativo() && (
          <a
            href="/descargas/ProDo.apk"
            download="ProDo.apk"
            className="mt-8 flex min-h-[52px] items-center gap-3 rounded-[14px] border border-line px-4 py-2.5 transition-colors duration-150 hover:border-line-2 hover:bg-surface"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-accent-line bg-accent-soft text-accent-text">
              <Download size={18} strokeWidth={2} />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-semibold text-text">Descargar app para Android</span>
              <span className="text-xs text-muted">APK · siempre la última versión</span>
            </span>
          </a>
        )}

        {esNativo() && (
          <button
            className="mt-8 min-h-11 w-full text-xs text-muted underline"
            onClick={() => setConfig(true)}
          >
            Cambiar servidor
          </button>
        )}
      </div>
    </main>
  );
}
