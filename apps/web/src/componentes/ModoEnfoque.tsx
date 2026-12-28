"use client";
// Modo enfoque (Pomodoro): vista a pantalla completa + indicador flotante cuando se minimiza.
// Se monta una sola vez en App; el estado vive en lib/enfoque.ts (localStorage).
import { useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  Coffee,
  Pause,
  Play,
  Settings2,
  SkipForward,
  Square,
  Target,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useState } from "react";
import { claves, useAccion } from "@/lib/datos";
import {
  NOMBRE_FASE,
  guardarConfigEnfoque,
  iniciarEnfoque,
  minutosDeTarea,
  mostrarEnfoque,
  pausarEnfoque,
  restanteMs,
  revisarFin,
  saltarFase,
  terminarEnfoque,
  textoTiempo,
  useConfigEnfoque,
  useEstadoEnfoque,
  useSesionesEnfoque,
  type ConfigEnfoque,
  type EstadoEnfoque,
} from "@/lib/enfoque";

/** Reloj que se refresca cada segundo mientras corre y revisa si la fase terminó. */
function useReloj(e: EstadoEnfoque | null) {
  const [ahora, setAhora] = useState(() => Date.now());
  const corriendo = Boolean(e?.finEn);
  const finEn = e?.finEn ?? null;
  useEffect(() => {
    revisarFin();
    if (!corriendo || !finEn) return;
    const tic = () => {
      setAhora(Date.now());
      revisarFin();
    };
    const cada = setInterval(tic, 1000);
    // Temporizador exacto al final (por si el intervalo se atrasa en segundo plano)
    const alFinal = setTimeout(tic, Math.max(0, finEn - Date.now()) + 50);
    const alVolver = () => document.visibilityState === "visible" && tic();
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", tic);
    return () => {
      clearInterval(cada);
      clearTimeout(alFinal);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", tic);
    };
  }, [corriendo, finEn]);
  return ahora;
}

export function Enfoque() {
  const e = useEstadoEnfoque();
  const ahora = useReloj(e);
  if (!e) return null;
  return e.visible ? <VistaEnfoque e={e} ahora={ahora} /> : <MiniEnfoque e={e} ahora={ahora} />;
}

function colorFase(e: EstadoEnfoque) {
  return e.fase === "trabajo" ? "var(--accent-text)" : "var(--c-mint)";
}

function VistaEnfoque({ e, ahora }: { e: EstadoEnfoque; ahora: number }) {
  const config = useConfigEnfoque();
  const sesiones = useSesionesEnfoque();
  const accion = useAccion();
  const qc = useQueryClient();
  const [ajustes, setAjustes] = useState(false);
  const [completando, setCompletando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resta = restanteMs(e, ahora);
  const progreso = e.duracionMs ? 1 - resta / e.duracionMs : 0;
  const corriendo = Boolean(e.finEn);
  const minutos = minutosDeTarea(sesiones, e.tareaId);

  // Espacio: iniciar/pausar. Escape: minimizar.
  useEffect(() => {
    const f = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (ev.key === "Escape") mostrarEnfoque(false);
      else if (ev.key === " ") {
        ev.preventDefault();
        if (e.finEn) pausarEnfoque();
        else iniciarEnfoque();
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [e.finEn]);

  async function completar() {
    setCompletando(true);
    setError(null);
    try {
      await accion("completar_tarea", { id: e.tareaId, completada: true });
      terminarEnfoque();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCompletando(false);
      qc.invalidateQueries({ queryKey: claves.tarea(e.tareaId) });
      qc.invalidateQueries({ queryKey: ["tareas"] });
    }
  }

  const mensaje =
    e.terminada === "trabajo"
      ? "Sesión terminada. Tómate un respiro."
      : e.terminada
        ? "Descanso terminado. Cuando quieras, seguimos."
        : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Modo enfoque: ${e.titulo}`}
      className="animar-aparecer fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-bg"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "max(20px, env(safe-area-inset-bottom))",
      }}
    >
      <div className="flex h-[58px] shrink-0 items-center justify-between px-4 pt-1.5">
        <button className="boton-icono" aria-label="Minimizar" title="Minimizar (Esc)" onClick={() => mostrarEnfoque(false)}>
          <ChevronDown size={22} strokeWidth={1.8} />
        </button>
        <span className="etiqueta-seccion">Modo enfoque</span>
        <button
          className={`boton-icono ${ajustes ? "bg-surface-2 text-text" : ""}`}
          aria-label="Ajustes del temporizador"
          aria-expanded={ajustes}
          onClick={() => setAjustes(!ajustes)}
        >
          <Settings2 size={20} strokeWidth={1.8} />
        </button>
      </div>

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center px-5">
        <h1 className="titulo-display mt-2 line-clamp-3 text-center text-[24px] leading-tight break-words">
          {e.titulo}
        </h1>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
          <span className="chip" style={{ color: colorFase(e) }}>
            {e.fase === "trabajo" ? <Target size={13} strokeWidth={2} /> : <Coffee size={13} strokeWidth={2} />}
            {NOMBRE_FASE[e.fase]}
          </span>
          <span className="chip">
            Sesión{" "}
            {e.fase === "trabajo" ? (e.hechas % config.ciclos) + 1 : e.hechas % config.ciclos || config.ciclos} de{" "}
            {config.ciclos}
          </span>
          {minutos > 0 && <span className="chip">{minutos} min en esta tarea</span>}
        </div>

        {ajustes ? (
          <AjustesEnfoque config={config} />
        ) : (
          <>
            <Anillo progreso={progreso} color={colorFase(e)}>
              <span
                className="text-[min(64px,max(48px,11dvh))] leading-none font-semibold tracking-[-0.04em] tabular-nums sm:text-[min(72px,max(48px,11dvh))]"
                aria-live="off"
              >
                {textoTiempo(resta)}
              </span>
              <span className="mt-2 text-sm text-muted">{corriendo ? "En marcha" : "En pausa"}</span>
            </Anillo>
            <p className="min-h-5 text-center text-sm text-text-2" role="status">
              {mensaje}
            </p>
          </>
        )}

        <div className="mt-5 flex items-center justify-center gap-3 [@media(max-height:560px)]:mt-2">
          <button
            className="boton-icono h-14 w-14 rounded-2xl bg-surface-2"
            aria-label="Terminar enfoque"
            title="Terminar"
            onClick={terminarEnfoque}
          >
            <Square size={20} strokeWidth={1.8} />
          </button>
          <button
            className="grid h-[72px] w-[72px] place-items-center rounded-[22px] bg-accent text-accent-ink transition duration-150 active:scale-95"
            aria-label={corriendo ? "Pausar" : "Iniciar"}
            onClick={corriendo ? pausarEnfoque : iniciarEnfoque}
          >
            {corriendo ? <Pause size={28} strokeWidth={2} /> : <Play size={28} strokeWidth={2} className="translate-x-[2px]" />}
          </button>
          <button
            className="boton-icono h-14 w-14 rounded-2xl bg-surface-2"
            aria-label={e.fase === "trabajo" ? "Saltar al descanso" : "Saltar el descanso"}
            title="Saltar"
            onClick={saltarFase}
          >
            <SkipForward size={20} strokeWidth={1.8} />
          </button>
        </div>

        <div className="mt-auto w-full pt-8 [@media(max-height:560px)]:pt-3">
          <button className="boton-suave w-full" onClick={completar} disabled={completando}>
            <Check size={18} strokeWidth={2} />
            {completando ? "Completando…" : "Completar tarea"}
          </button>
          {error && <p className="mt-2 text-center text-sm text-danger">{error}</p>}
        </div>
      </div>
    </div>
  );
}

function Anillo({
  progreso,
  color,
  children,
}: {
  progreso: number;
  color: string;
  children: React.ReactNode;
}) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const p = Math.min(1, Math.max(0, progreso));
  return (
    <div
      className="relative my-6 aspect-square w-[min(78vw,320px,max(180px,42dvh))] shrink-0 [@media(max-height:560px)]:my-2 [@media(max-height:560px)]:w-[180px]"
      role="progressbar"
      aria-label="Progreso de la fase"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(p * 100)}
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="3" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
          className="transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

function AjustesEnfoque({ config }: { config: ConfigEnfoque }) {
  const campo = (clave: "trabajo" | "corto" | "largo" | "ciclos", etiqueta: string, sufijo: string) => (
    <label className="grid gap-1">
      <span className="etiqueta-seccion">{etiqueta}</span>
      <span className="flex items-center gap-2">
        <input
          type="number"
          inputMode="numeric"
          min={1}
          className="campo text-center tabular-nums"
          defaultValue={config[clave]}
          onBlur={(ev) => guardarConfigEnfoque({ [clave]: Number(ev.target.value) })}
        />
        <span className="w-12 text-sm text-muted">{sufijo}</span>
      </span>
    </label>
  );
  return (
    <div className="tarjeta animar-aparecer my-6 [@media(max-height:560px)]:my-3 grid w-full gap-4 p-4">
      <div className="grid grid-cols-2 gap-3">
        {campo("trabajo", "Enfoque", "min")}
        {campo("corto", "Descanso corto", "min")}
        {campo("largo", "Descanso largo", "min")}
        {campo("ciclos", "Sesiones por tanda", "")}
      </div>
      <Interruptor
        activo={config.sonido}
        onCambio={(v) => guardarConfigEnfoque({ sonido: v })}
        Icono={config.sonido ? Volume2 : VolumeX}
        texto="Sonido al terminar"
      />
      <Interruptor
        activo={config.autoSiguiente}
        onCambio={(v) => guardarConfigEnfoque({ autoSiguiente: v })}
        Icono={Play}
        texto="Empezar sola la siguiente fase"
      />
      <p className="text-xs text-muted">Los cambios valen desde la próxima fase.</p>
    </div>
  );
}

function Interruptor({
  activo,
  onCambio,
  Icono,
  texto,
}: {
  activo: boolean;
  onCambio: (v: boolean) => void;
  Icono: typeof Play;
  texto: string;
}) {
  return (
    <button
      role="switch"
      aria-checked={activo}
      className="flex min-h-11 items-center gap-3 text-left text-[15px]"
      onClick={() => onCambio(!activo)}
    >
      <Icono size={18} strokeWidth={1.8} className="text-muted" />
      <span className="flex-1">{texto}</span>
      <span
        className={`relative h-6 w-10 rounded-full transition-colors duration-150 ${activo ? "bg-accent" : "bg-surface-3"}`}
        aria-hidden
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow-sm transition-transform duration-150 ${activo ? "translate-x-[18px]" : "translate-x-0.5"}`}
        />
      </span>
    </button>
  );
}

/** Indicador flotante del temporizador cuando la vista de enfoque está minimizada. */
function MiniEnfoque({ e, ahora }: { e: EstadoEnfoque; ahora: number }) {
  const corriendo = Boolean(e.finEn);
  const resta = restanteMs(e, ahora);
  const p = e.duracionMs ? 1 - resta / e.duracionMs : 0;
  return (
    <div
      className="animar-subir fixed right-3.5 z-[25] flex items-center gap-1 rounded-2xl border border-line-2 bg-[var(--nav)] p-1 pl-1 backdrop-blur-md lg:right-6 lg:!bottom-6"
      style={{ bottom: "calc(max(16px, env(safe-area-inset-bottom)) + 72px)" }}
    >
      <button
        className="flex min-h-11 max-w-[56vw] items-center gap-2.5 rounded-xl px-2 text-left transition duration-150 hover:bg-surface-2 sm:max-w-[260px]"
        onClick={() => mostrarEnfoque(true)}
        aria-label={`Abrir modo enfoque: ${NOMBRE_FASE[e.fase]}, quedan ${textoTiempo(resta)}`}
      >
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0 -rotate-90" aria-hidden>
          <circle cx="10" cy="10" r="8" fill="none" stroke="var(--surface-3)" strokeWidth="2.5" />
          <circle
            cx="10"
            cy="10"
            r="8"
            fill="none"
            stroke={colorFase(e)}
            strokeWidth="2.5"
            strokeDasharray={2 * Math.PI * 8}
            strokeDashoffset={2 * Math.PI * 8 * (1 - Math.min(1, p))}
          />
        </svg>
        <span className="flex min-w-0 flex-col">
          <span className="text-[15px] leading-tight font-semibold tabular-nums">{textoTiempo(resta)}</span>
          <span className="truncate text-xs text-muted">{e.titulo}</span>
        </span>
      </button>
      <button
        className="boton-icono"
        aria-label={corriendo ? "Pausar" : "Iniciar"}
        onClick={corriendo ? pausarEnfoque : iniciarEnfoque}
      >
        {corriendo ? <Pause size={18} strokeWidth={2} /> : <Play size={18} strokeWidth={2} />}
      </button>
    </div>
  );
}
