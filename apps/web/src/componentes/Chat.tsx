"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { urlApi } from "@/lib/config";
import { usePerfil } from "@/lib/datos";
import { navegar } from "@/lib/ruta";
import { supabase } from "@/lib/supabase";

interface Mensaje {
  rol: "usuario" | "modelo";
  texto: string;
  acciones?: string[];
  error?: boolean;
}

const CLAVE_AVISO = "prodo-aviso-gemini";
const CLAVE_HISTORIAL = "prodo-chat";

export function Chat() {
  const [mensajes, setMensajes] = useState<Mensaje[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(CLAVE_HISTORIAL) ?? "[]");
    } catch {
      return [];
    }
  });
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [aviso, setAviso] = useState(() => !localStorage.getItem(CLAVE_AVISO));
  const { data: perfil } = usePerfil();
  const qc = useQueryClient();
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sessionStorage.setItem(CLAVE_HISTORIAL, JSON.stringify(mensajes.slice(-40)));
    fin.current?.scrollIntoView({ behavior: "smooth" });
  }, [mensajes]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if (!t || pensando) return;
    const nuevos: Mensaje[] = [...mensajes, { rol: "usuario", texto: t }];
    setMensajes(nuevos);
    setTexto("");
    setPensando(true);
    try {
      const { data } = await supabase().auth.getSession();
      const r = await fetch(urlApi("/api/chat"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${data.session?.access_token ?? ""}`,
        },
        body: JSON.stringify({
          mensajes: nuevos.filter((m) => !m.error).map(({ rol, texto }) => ({ rol, texto })),
          zonaHoraria: perfil?.zona_horaria ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });
      const cuerpo = await r.json().catch(() => ({}));
      if (!r.ok) {
        const msj =
          r.status === 429
            ? (cuerpo.error ?? "Gemini está ocupado (límite gratuito). Intenta en un minuto.")
            : (cuerpo.error ?? "No pude responder ahora.");
        setMensajes((m) => [...m, { rol: "modelo", texto: msj, error: true }]);
      } else {
        setMensajes((m) => [
          ...m,
          { rol: "modelo", texto: cuerpo.texto, acciones: cuerpo.acciones },
        ]);
        if (cuerpo.acciones?.length) {
          qc.invalidateQueries({ queryKey: ["tareas"] });
          qc.invalidateQueries({ queryKey: ["tarea"] });
          qc.invalidateQueries({ queryKey: ["grupos"] });
          qc.invalidateQueries({ queryKey: ["etiquetas"] });
        }
      }
    } catch {
      setMensajes((m) => [
        ...m,
        { rol: "modelo", texto: "Sin conexión con el servidor del chat.", error: true },
      ]);
    } finally {
      setPensando(false);
    }
  }

  return (
    <aside
      className="fixed inset-0 z-50 flex flex-col bg-white md:inset-y-0 md:right-0 md:left-auto md:w-[400px] md:border-l md:border-zinc-200 md:shadow-2xl dark:bg-zinc-950 md:dark:border-zinc-800"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      <div className="flex items-center gap-2 border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
        <span className="text-lg">✨</span>
        <span className="flex-1 font-semibold">Asistente (Gemini)</span>
        {mensajes.length > 0 && (
          <button className="text-xs text-zinc-500" onClick={() => setMensajes([])}>
            Limpiar
          </button>
        )}
        <button
          className="boton-icono"
          aria-label="Cerrar chat"
          onClick={() => navegar({ chat: false })}
        >
          ✕
        </button>
      </div>

      {aviso && (
        <div className="m-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <b>Aviso:</b> este chat usa el nivel gratuito de Gemini. En ese nivel, Google puede usar
          lo que escribas para mejorar sus modelos. No compartas datos sensibles.
          <button
            className="mt-2 block font-semibold underline"
            onClick={() => {
              localStorage.setItem(CLAVE_AVISO, "1");
              setAviso(false);
            }}
          >
            Entendido
          </button>
        </div>
      )}

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {mensajes.length === 0 && (
          <div className="mt-6 text-center text-sm text-zinc-500">
            <p>Pídeme cosas como:</p>
            <p className="mt-2 italic">
              “Crea una tarea para mañana a las 3 pm: comprar materiales, con una lista de pintura,
              pinceles y lienzo”
            </p>
            <p className="mt-2 italic">“¿Qué tengo vencido?”</p>
            <p className="mt-2 italic">
              “Comparte el proyecto Tesis con beto@correo.com como lector”
            </p>
          </div>
        )}
        {mensajes.map((m, i) => (
          <div key={i} className={`flex ${m.rol === "usuario" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap ${
                m.rol === "usuario"
                  ? "bg-indigo-600 text-white"
                  : m.error
                    ? "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200"
                    : "bg-zinc-100 dark:bg-zinc-800"
              }`}
            >
              {m.texto}
              {m.acciones && m.acciones.length > 0 && (
                <div className="mt-1 text-[11px] opacity-60">🔧 {m.acciones.join(", ")}</div>
              )}
            </div>
          </div>
        ))}
        {pensando && <div className="text-sm text-zinc-500">Pensando…</div>}
        <div ref={fin} />
      </div>

      <form
        onSubmit={enviar}
        className="flex gap-2 border-t border-zinc-200 p-2 dark:border-zinc-800"
      >
        <input
          className="campo"
          placeholder="Escribe un mensaje…"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          enterKeyHint="send"
        />
        <button className="boton-primario" disabled={pensando || !texto.trim()} aria-label="Enviar">
          ➤
        </button>
      </form>
    </aside>
  );
}
