"use client";
import { KeyRound } from "lucide-react";
import { useState } from "react";
import { terminarRecuperacion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { CampoContrasena, LARGO_MINIMO, traducirError } from "./Login";
import { Logo } from "./ui";

/** Se muestra al volver desde el enlace de "¿Olvidaste tu contraseña?". */
export function NuevaContrasena() {
  const [contrasena, setContrasena] = useState("");
  const [repetida, setRepetida] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (contrasena.length < LARGO_MINIMO) {
      return setError(`La contraseña debe tener al menos ${LARGO_MINIMO} caracteres.`);
    }
    if (contrasena !== repetida) return setError("Las contraseñas no coinciden.");
    setOcupado(true);
    const { error } = await supabase().auth.updateUser({ password: contrasena });
    setOcupado(false);
    if (error) setError(traducirError(error.message));
    else terminarRecuperacion();
  }

  return (
    <main
      className="flex min-h-dvh items-center justify-center p-6"
      style={{ paddingTop: "max(24px, env(safe-area-inset-top))", paddingBottom: "max(24px, env(safe-area-inset-bottom))" }}
    >
      <div className="w-full max-w-sm">
        <div className="mb-10">
          <Logo tam={48} />
          <h1 className="titulo-display mt-6 text-[40px] leading-none">ProDo</h1>
        </div>

        <h2 className="mb-2 text-xl font-semibold text-text">Crea tu contraseña nueva</h2>
        <p className="mb-4 text-sm leading-relaxed text-text-2">
          La usarás junto con tu correo para entrar a ProDo.
        </p>

        <form onSubmit={guardar} className="flex flex-col gap-3">
          <CampoContrasena valor={contrasena} cambiar={setContrasena} nueva etiqueta="Contraseña nueva" />
          <CampoContrasena valor={repetida} cambiar={setRepetida} nueva etiqueta="Repite la contraseña" />

          {error && <p className="text-sm text-danger" role="alert">{error}</p>}

          <button className="boton-primario mt-1 h-[50px]" disabled={ocupado}>
            <KeyRound size={18} strokeWidth={2} />
            {ocupado ? "Guardando…" : "Guardar y entrar"}
          </button>
        </form>

        <button
          type="button"
          className="mt-3 min-h-11 w-full text-sm text-muted underline transition-colors duration-150 hover:text-text"
          onClick={terminarRecuperacion}
        >
          Ahora no
        </button>
      </div>
    </main>
  );
}
