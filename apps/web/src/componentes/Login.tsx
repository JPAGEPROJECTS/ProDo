"use client";
import { App as AppNativa } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Download, Eye, EyeOff, LogIn, Send, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { esNativo, URL_RETORNO_NATIVO } from "@/lib/plataforma";
import { supabase } from "@/lib/supabase";
import { ConfigServidor } from "./ConfigServidor";
import { Logo } from "./ui";

type Modo = "entrar" | "crear" | "recuperar";

export const LARGO_MINIMO = 6;

/** "@ana" es un nombre de usuario; "ana@dominio.com", un correo. */
const esCorreo = (texto: string) => texto.indexOf("@") > 0;

/** Mensajes de Supabase Auth en español. */
export function traducirError(mensaje: string): string {
  const m = mensaje.toLowerCase();
  if (m.includes("invalid login credentials")) return "Correo o contraseña incorrectos.";
  if (m.includes("already registered") || m.includes("already been registered"))
    return "Ya existe una cuenta con ese correo. Inicia sesión.";
  if (m.includes("email not confirmed")) return "Tu correo aún no está confirmado.";
  if (m.includes("different from the old")) return "La contraseña nueva debe ser distinta de la anterior.";
  if (m.includes("password should be")) return `La contraseña debe tener al menos ${LARGO_MINIMO} caracteres.`;
  if (m.includes("invalid") && m.includes("email")) return "Ese correo no es válido.";
  if (m.includes("signups not allowed") || m.includes("signup is disabled"))
    return "El registro de cuentas nuevas está desactivado.";
  if (m.includes("rate limit") || m.includes("too many")) return "Demasiados intentos. Espera un momento.";
  if (m.includes("failed to fetch") || m.includes("network")) return "Sin conexión. Revisa tu internet.";
  return mensaje;
}

/** Campo de contraseña con botón para mostrarla u ocultarla. */
export function CampoContrasena({
  valor,
  cambiar,
  nueva,
  etiqueta = "Contraseña",
}: {
  valor: string;
  cambiar: (v: string) => void;
  nueva: boolean;
  etiqueta?: string;
}) {
  const [ver, setVer] = useState(false);
  return (
    <label className="flex flex-col gap-1.5">
      <span className="etiqueta-seccion">{etiqueta}</span>
      <span className="relative block">
        <input
          className="campo w-full pr-12"
          type={ver ? "text" : "password"}
          required
          minLength={nueva ? LARGO_MINIMO : undefined}
          autoComplete={nueva ? "new-password" : "current-password"}
          placeholder={nueva ? `Mínimo ${LARGO_MINIMO} caracteres` : "Tu contraseña"}
          value={valor}
          onChange={(e) => cambiar(e.target.value)}
        />
        <button
          type="button"
          className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted transition-colors duration-150 hover:text-text"
          aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"}
          onClick={() => setVer((v) => !v)}
        >
          {ver ? <EyeOff size={18} strokeWidth={2} /> : <Eye size={18} strokeWidth={2} />}
        </button>
      </span>
    </label>
  );
}

const TITULOS: Record<Modo, string> = {
  entrar: "Iniciar sesión",
  crear: "Crear cuenta",
  recuperar: "Recuperar contraseña",
};

export function Login() {
  const [modo, setModo] = useState<Modo>("entrar");
  const [nombre, setNombre] = useState("");
  const [correo, setCorreo] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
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

  function cambiarModo(nuevo: Modo) {
    setModo(nuevo);
    setError(null);
    setAviso(null);
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setAviso(null);
    if (modo === "crear" && contrasena.length < LARGO_MINIMO) {
      return setError(`La contraseña debe tener al menos ${LARGO_MINIMO} caracteres.`);
    }
    setOcupado(true);
    let email = correo.trim();
    if (modo === "entrar" && !esCorreo(email)) {
      // Con nombre de usuario: la base entrega el correo solo si la contraseña es correcta
      const { data, error } = await supabase().rpc("correo_para_entrar", {
        p_usuario: email,
        p_contrasena: contrasena,
      });
      if (error || !data) {
        setError(error ? traducirError(error.message) : "Usuario o contraseña incorrectos.");
        return setOcupado(false);
      }
      email = data;
    }
    if (modo === "recuperar") {
      // El enlace del correo vuelve a ProDo y Supabase avisa con PASSWORD_RECOVERY
      // (ver sesion.tsx), que muestra la pantalla para poner la contraseña nueva.
      const { error } = await supabase().auth.resetPasswordForEmail(email, {
        redirectTo: esNativo() ? URL_RETORNO_NATIVO : location.origin + "/",
      });
      if (error) setError(traducirError(error.message));
      else
        setAviso(
          `Si hay una cuenta con ${email}, te llegará un correo con un enlace para crear una contraseña nueva. Ábrelo en este mismo dispositivo.`,
        );
    } else if (modo === "entrar") {
      const { error } = await supabase().auth.signInWithPassword({ email, password: contrasena });
      if (error) setError(traducirError(error.message));
    } else {
      // asegurarPerfil() copia full_name a perfiles.nombre al iniciar la sesión
      const { data, error } = await supabase().auth.signUp({
        email,
        password: contrasena,
        options: { data: { full_name: nombre.trim(), usuario: nombre.trim().toLowerCase() } },
      });
      if (error) setError(traducirError(error.message));
      else if (!data.session) {
        // Pasa si en Supabase sigue activo "Confirm email"
        setAviso("Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.");
        setModo("entrar");
      }
    }
    setOcupado(false);
  }

  if (config) return <ConfigServidor />;

  return (
    <main
      className="flex min-h-dvh items-center justify-center p-6"
      style={{ paddingTop: "max(24px, env(safe-area-inset-top))", paddingBottom: "max(24px, env(safe-area-inset-bottom))" }}
    >
      <div className="w-full max-w-sm">
        <div className="mb-10 [@media(max-height:560px)]:mb-5">
          <Logo tam={48} />
          <h1 className="titulo-display mt-6 text-[40px] leading-none [@media(max-height:560px)]:mt-3 [@media(max-height:560px)]:text-[32px]">ProDo</h1>
          <p className="mt-2 text-[15px] text-muted">Tareas en equipo, también con IA.</p>
        </div>

        <h2 className="mb-4 text-xl font-semibold text-text">
          {TITULOS[modo]}
        </h2>
        {modo === "recuperar" && (
          <p className="-mt-2 mb-4 text-sm leading-relaxed text-text-2">
            Escribe tu correo y te enviamos un enlace para crear una contraseña nueva. Sirve también si
            antes entrabas con el enlace mágico y nunca tuviste contraseña.
          </p>
        )}

        <form onSubmit={enviar} className="flex flex-col gap-3">
          {modo === "crear" && (
            <label className="flex flex-col gap-1.5">
              <span className="etiqueta-seccion">Nombre de usuario</span>
              <input
                className="campo"
                required
                autoComplete="name"
                maxLength={60}
                placeholder="Cómo te verán los demás"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
              />
              <span className="text-xs text-muted">Si no lleva espacios, también podrás entrar con él.</span>
            </label>
          )}
          <label className="flex flex-col gap-1.5">
            <span className="etiqueta-seccion">{modo === "entrar" ? "Correo o usuario" : "Correo"}</span>
            <input
              className="campo"
              type={modo === "entrar" ? "text" : "email"}
              required
              autoComplete={modo === "entrar" ? "username" : "email"}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder={modo === "entrar" ? "tu@correo.com o tu usuario" : "tu@correo.com"}
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
            />
          </label>
          {modo !== "recuperar" && (
            <CampoContrasena valor={contrasena} cambiar={setContrasena} nueva={modo === "crear"} />
          )}
          {modo === "entrar" && (
            <button
              type="button"
              className="-mt-1 min-h-11 self-end text-sm text-muted underline transition-colors duration-150 hover:text-text"
              onClick={() => cambiarModo("recuperar")}
            >
              ¿Olvidaste tu contraseña?
            </button>
          )}

          {error && <p className="text-sm text-danger" role="alert">{error}</p>}
          {aviso && <p className="text-sm text-text-2" role="status">{aviso}</p>}

          <button className="boton-primario mt-1 h-[50px]" disabled={ocupado}>
            {modo === "entrar" && <LogIn size={18} strokeWidth={2} />}
            {modo === "crear" && <UserPlus size={18} strokeWidth={2} />}
            {modo === "recuperar" && <Send size={18} strokeWidth={2} />}
            {ocupado ? "Un momento…" : { entrar: "Entrar", crear: "Crear cuenta", recuperar: "Enviar enlace" }[modo]}
          </button>
        </form>

        <p className="mt-3 text-center text-sm text-muted">
          {modo === "entrar" ? "¿No tienes cuenta?" : modo === "crear" ? "¿Ya tienes cuenta?" : "¿Te acordaste?"}{" "}
          <button
            type="button"
            className="min-h-11 font-semibold text-text underline"
            onClick={() => cambiarModo(modo === "entrar" ? "crear" : "entrar")}
          >
            {modo === "entrar" ? "Crear cuenta" : "Iniciar sesión"}
          </button>
        </p>

        <div className="etiqueta-seccion my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-line" /> o
          <div className="h-px flex-1 bg-line" />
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
