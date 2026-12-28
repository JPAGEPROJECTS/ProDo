"use client";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp, RotateCcw, Sparkles, TriangleAlert, X, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { urlApi } from "@/lib/config";
import { usePerfil } from "@/lib/datos";
import { navegar } from "@/lib/ruta";
import { supabase } from "@/lib/supabase";
import { Markdown } from "./Markdown";

interface Mensaje {
  rol: "usuario" | "modelo";
  texto: string;
  acciones?: string[];
  error?: boolean;
  hora?: string;
}

const CLAVE_AVISO = "prodo-aviso-gemini";
const CLAVE_HISTORIAL = "prodo-chat";

const SUGERENCIAS = [
  "¿Qué tengo para hoy?",
  "Mover vencidas a mañana",
  "Resumen de la semana",
  "Crea una tarea para mañana a las 9 am",
];

const NOMBRE_ACCION: Record<string, string> = {
  crear_tarea: "Tarea creada",
  editar_tarea: "Tarea editada",
  completar_tarea: "Tarea completada",
  borrar_tarea: "Tarea borrada",
  mover_tarea: "Tarea movida",
  asignar_tarea: "Tarea asignada",
  crear_grupo: "Lista o grupo creado",
  editar_grupo: "Lista o grupo editado",
  archivar_grupo: "Lista archivada",
  borrar_grupo: "Lista o grupo borrado",
  compartir: "Compartido",
  dejar_de_compartir: "Acceso quitado",
  agregar_bloques: "Contenido agregado",
  editar_bloque: "Contenido editado",
  marcar_checkbox: "Casilla marcada",
  reordenar_bloques: "Contenido reordenado",
  borrar_bloque: "Contenido borrado",
  etiquetar_tarea: "Etiqueta puesta",
  quitar_etiqueta: "Etiqueta quitada",
};
// Las de solo lectura no se muestran como acciones
const SOLO_LECTURA = new Set([
  "buscar_tareas",
  "ver_tarea",
  "listar_grupos",
  "listar_etiquetas",
  "ver_compartidos",
]);

function horaAhora() {
  return new Date().toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" });
}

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
  }, [mensajes, pensando]);

  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && navegar({ chat: false });
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);

  async function enviar(t: string) {
    t = t.trim();
    if (!t || pensando) return;
    const nuevos: Mensaje[] = [...mensajes, { rol: "usuario", texto: t, hora: horaAhora() }];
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

  const primeraHora = mensajes.find((m) => m.hora)?.hora;

  return (
    <aside
      className="animar-aparecer fixed inset-0 z-50 flex flex-col bg-bg md:inset-y-0 md:right-0 md:left-auto md:w-[420px] md:border-l md:border-line"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
      aria-label="Asistente"
    >
      <div className="flex shrink-0 items-center gap-3 border-b border-line px-4 pt-2 pb-3.5 [@media(max-height:560px)]:pb-2">
        <div className="grid h-[38px] w-[38px] place-items-center rounded-xl border border-accent-line bg-accent-soft text-accent-text">
          <Sparkles size={20} strokeWidth={1.8} />
        </div>
        <div className="min-w-0 flex-1">
          <b className="block text-base font-semibold">Asistente</b>
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <i className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--c-mint)]" />
            Gemini · conectado
          </span>
        </div>
        {mensajes.length > 0 && (
          <button
            className="boton-icono"
            aria-label="Nueva conversación"
            title="Nueva conversación"
            onClick={() => setMensajes([])}
          >
            <RotateCcw size={20} strokeWidth={1.8} />
          </button>
        )}
        <button
          className="boton-icono bg-surface-2"
          aria-label="Cerrar asistente"
          onClick={() => navegar({ chat: false })}
        >
          <X size={20} strokeWidth={1.8} />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-3.5 overflow-y-auto px-4 py-[18px] [@media(max-height:560px)]:py-3">
        {aviso && (
          <div className="tarjeta flex gap-3 p-3.5 text-[13px] leading-relaxed text-text-2">
            <TriangleAlert size={18} strokeWidth={1.8} className="mt-0.5 shrink-0 text-overdue" />
            <div>
              Este chat usa el nivel gratuito de Gemini: Google puede usar lo que escribas para
              mejorar sus modelos. No compartas datos sensibles.
              <button
                className="mt-2 block min-h-9 font-semibold max-md:min-h-11 text-accent-text"
                onClick={() => {
                  localStorage.setItem(CLAVE_AVISO, "1");
                  setAviso(false);
                }}
              >
                Entendido
              </button>
            </div>
          </div>
        )}

        {mensajes.length === 0 && (
          <div className="mt-6 px-2 text-center">
            <p className="text-[15px] font-semibold">Pídele algo a tus tareas</p>
            <p className="mx-auto mt-1 max-w-xs text-sm text-muted">
              Puedo crear, mover, completar y compartir tareas por ti. Por ejemplo: “Crea una
              tarea para mañana a las 3 pm con una lista de pintura, pinceles y lienzo”.
            </p>
          </div>
        )}

        {primeraHora && (
          <div className="self-center rounded-lg bg-surface px-2.5 py-1 text-[11.5px] text-muted">
            Hoy, {primeraHora}
          </div>
        )}

        {mensajes.map((m, i) =>
          m.rol === "usuario" ? (
            <div
              key={i}
              className="max-w-[80%] self-end [overflow-wrap:anywhere] rounded-[18px_18px_6px_18px] border border-line-2 bg-surface-2 px-3.5 py-[11px] text-[15px] leading-[1.4] whitespace-pre-wrap"
            >
              {m.texto}
            </div>
          ) : (
            <div
              key={i}
              className={`max-w-[92%] min-w-0 text-[15px] [overflow-wrap:anywhere] leading-normal ${m.error ? "text-overdue" : "text-text-2"}`}
            >
              {m.error ? (
                <p className="flex gap-2">
                  <TriangleAlert size={18} strokeWidth={1.8} className="mt-0.5 shrink-0" />
                  {m.texto}
                </p>
              ) : (
                <Markdown texto={m.texto} />
              )}
              <TarjetaAcciones acciones={m.acciones} />
            </div>
          ),
        )}
        {pensando && (
          <div className="flex gap-1 py-1" aria-label="Pensando">
            {[0, 1, 2].map((i) => (
              <i
                key={i}
                className="h-1.5 w-1.5 rounded-full bg-muted"
                style={{ animation: `latido 1.2s ${i * 0.15}s infinite` }}
              />
            ))}
          </div>
        )}
        <div ref={fin} />
      </div>

      {!pensando && (
        <div className="flex max-h-[25dvh] shrink-0 flex-wrap gap-2 overflow-y-auto px-4 pb-2.5 [@media(max-height:560px)]:max-h-[20dvh]">
          {SUGERENCIAS.map((s) => (
            <button
              key={s}
              onClick={() => enviar(s)}
              className="min-h-9 max-w-full rounded-xl max-md:min-h-11 border border-line-2 px-3 text-[13px] text-text-2 transition hover:bg-surface-2"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          enviar(texto);
        }}
        className="mx-3 mb-3 flex shrink-0 items-center gap-2 rounded-[18px] border border-line-2 bg-surface py-1.5 pr-1.5 pl-4 transition focus-within:border-accent-line"
      >
        <input
          className="min-w-0 flex-1 bg-transparent text-base text-text outline-none placeholder:text-muted"
          placeholder="Pídele algo a tus tareas…"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          enterKeyHint="send"
          aria-label="Mensaje"
        />
        <button
          className="grid h-11 w-11 shrink-0 place-items-center rounded-[13px] md:h-10 md:w-10 bg-accent text-accent-ink transition duration-150 active:scale-95 disabled:opacity-40"
          disabled={pensando || !texto.trim()}
          aria-label="Enviar"
        >
          <ArrowUp size={20} strokeWidth={2.4} />
        </button>
      </form>
    </aside>
  );
}

function TarjetaAcciones({ acciones }: { acciones?: string[] }) {
  const hechas = [...new Set((acciones ?? []).filter((a) => !SOLO_LECTURA.has(a)))];
  if (!hechas.length) return null;
  return (
    <div className="tarjeta mt-2.5 overflow-hidden">
      <div className="flex items-center gap-2 border-b border-line bg-accent-soft px-3 py-[9px] text-xs font-semibold text-accent-text">
        <Zap size={14} strokeWidth={2} />
        {hechas.length === 1 ? NOMBRE_ACCION[hechas[0]] ?? hechas[0] : "Cambios hechos"}
      </div>
      {hechas.length > 1 && (
        <ul className="flex flex-wrap gap-1.5 p-3">
          {hechas.map((a) => (
            <li key={a} className="chip">
              {NOMBRE_ACCION[a] ?? a.replace(/_/g, " ")}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
