"use client";
// Piezas visuales compartidas del rediseño "tinta y lima".
import { Check, ChevronLeft, Share2 } from "lucide-react";
import type { ReactNode } from "react";
import { leerAvatar } from "@/lib/avatares";
import { useAvatarDe } from "@/lib/datos";
import { ContenidoAvatar, iniciales } from "./AvatarArte";

/** Casilla cuadrada; toma el color de la variable --tc si existe. */
export function Casilla({
  marcada,
  onCambio,
  tam = "normal",
  deshabilitada,
  etiqueta,
}: {
  marcada: boolean;
  onCambio?: () => void;
  tam?: "normal" | "chica" | "grande";
  deshabilitada?: boolean;
  etiqueta: string;
}) {
  const caja =
    tam === "chica"
      ? "h-[18px] w-[18px] rounded-[5px]"
      : tam === "grande"
        ? "h-6 w-6 rounded-[8px]"
        : "h-[22px] w-[22px] rounded-[7px]";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={marcada}
      aria-label={etiqueta}
      disabled={deshabilitada}
      onClick={(e) => {
        e.stopPropagation();
        onCambio?.();
      }}
      className="-m-[11px] grid shrink-0 place-items-center p-[11px] disabled:cursor-default"
    >
      <span
        className={`${caja} grid place-items-center border-2 transition duration-150 ${
          marcada ? "text-accent-ink" : "bg-[var(--casilla-fondo)]"
        }`}
        style={{
          // Borde con contraste AA sobre la tarjeta (antes era --line-2 y casi no se veía)
          borderColor: marcada
            ? "var(--tc-fill, var(--accent))"
            : "var(--tc-line, var(--casilla-borde))",
          background: marcada ? "var(--tc-fill, var(--accent))" : undefined,
        }}
      >
        {marcada && <Check size={tam === "chica" ? 12 : 15} strokeWidth={3.2} />}
      </span>
    </button>
  );
}

/** Interruptor tipo iOS. */
export function Interruptor({
  activo,
  onCambio,
  etiqueta,
}: {
  activo: boolean;
  onCambio: (v: boolean) => void;
  etiqueta: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={etiqueta}
      onClick={() => onCambio(!activo)}
      className={`relative h-7 w-[46px] shrink-0 rounded-full transition duration-200 ${
        activo ? "bg-accent" : "bg-surface-3"
      }`}
    >
      <span
        className={`absolute top-[3px] h-[22px] w-[22px] rounded-full transition-all duration-200 ${
          activo ? "left-[21px] bg-accent-ink" : "left-[3px] bg-muted"
        }`}
      />
    </button>
  );
}

/** Encabezado de una pantalla secundaria: botón atrás + título grande. */
export function CabeceraPagina({
  titulo,
  onAtras,
  derecha,
}: {
  titulo: string;
  onAtras: () => void;
  derecha?: ReactNode;
}) {
  return (
    <>
      <div className="flex h-[58px] items-center justify-between px-4 pt-1.5">
        <button className="boton-icono bg-surface-2" aria-label="Volver" onClick={onAtras}>
          <ChevronLeft size={20} strokeWidth={1.8} />
        </button>
        <div className="flex gap-1">{derecha}</div>
      </div>
      <h1 className="titulo-display px-5 pt-1 pb-4 text-[30px] leading-tight [overflow-wrap:anywhere]">{titulo}</h1>
    </>
  );
}

/** Anillo de progreso hechas/total. */
export function Anillo({ hechas, total }: { hechas: number; total: number }) {
  const r = 27;
  const c = 2 * Math.PI * r;
  const p = total ? hechas / total : 0;
  return (
    <div
      className="relative h-16 w-16 shrink-0"
      role="img"
      aria-label={`${hechas} de ${total} hechas`}
    >
      <svg width="64" height="64" viewBox="0 0 64 64" className="-rotate-90">
        <circle cx="32" cy="32" r={r} stroke="var(--surface-3)" strokeWidth="6" fill="none" />
        <circle
          cx="32"
          cy="32"
          r={r}
          stroke="var(--accent)"
          strokeWidth="6"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
          className="transition-[stroke-dashoffset] duration-300"
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center tabular-nums">
        <div>
          <b className="block text-base leading-none font-semibold">
            {hechas}/{total}
          </b>
          <span className="text-[10px] text-muted">hechas</span>
        </div>
      </div>
    </div>
  );
}

export { iniciales };

/** Mi avatar (barra lateral, Ajustes): cuadrado con iniciales en acento, o el avatar elegido. */
export function Avatar({
  texto,
  tam = 38,
  avatar,
}: {
  texto: string;
  tam?: number;
  avatar?: string | null;
}) {
  if (avatar && leerAvatar(avatar).tipo !== "iniciales")
    return <ContenidoAvatar avatar={avatar} texto={texto} color="var(--accent)" tam={tam} forma="cuadrado" />;
  return (
    <div
      className="grid shrink-0 place-items-center rounded-xl border border-accent-line bg-accent-soft text-sm font-bold text-accent-text"
      style={{ width: tam, height: tam }}
      aria-hidden
    >
      {iniciales(texto)}
    </div>
  );
}

// Cada persona con un color fijo (sale de su id), para reconocerla de un vistazo
const COLORES_PERSONA = ["--c-sky", "--c-coral", "--c-mint", "--c-violet", "--c-amber", "--c-pink"];
export function colorPersona(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `var(${COLORES_PERSONA[h % COLORES_PERSONA.length]})`;
}

/**
 * Avatar redondo de otra persona (iniciales sobre su color). Con `insignia`, lleva encima un
 * pequeño icono de compartir: "esta tarea te la compartió esta persona".
 */
export function AvatarPersona({
  id,
  texto,
  tam = 22,
  insignia = false,
  titulo,
  avatar,
}: {
  id: string;
  texto: string;
  tam?: number;
  insignia?: boolean;
  titulo?: string;
  /** Si no se pasa, se busca en los perfiles ya cargados (mapa de compartidos). */
  avatar?: string | null;
}) {
  const color = colorPersona(id);
  const deMapa = useAvatarDe(avatar === undefined ? id : null);
  const valor = avatar === undefined ? deMapa : avatar;
  return (
    <span className="relative inline-flex shrink-0" title={titulo ?? texto}>
      <ContenidoAvatar avatar={valor} texto={texto} color={color} tam={tam} />
      {insignia && (
        <span
          className="absolute -top-[5px] -right-[5px] grid place-items-center rounded-full border border-surface bg-text text-bg"
          style={{ width: Math.round(tam * 0.6), height: Math.round(tam * 0.6) }}
          aria-hidden
        >
          <Share2 size={Math.max(8, Math.round(tam * 0.36))} strokeWidth={2.4} />
        </span>
      )}
    </span>
  );
}

/** Varias personas encimadas (como mucho `max`, el resto como "+N"). */
export function PilaAvatares({
  personas,
  tam = 22,
  max = 3,
}: {
  personas: { id: string; texto: string }[];
  tam?: number;
  max?: number;
}) {
  const visibles = personas.slice(0, max);
  const resto = personas.length - visibles.length;
  return (
    <span className="inline-flex items-center" title={personas.map((p) => p.texto).join(", ")}>
      {visibles.map((p, i) => (
        <span
          key={p.id}
          className="rounded-full ring-2 ring-surface"
          style={{ marginLeft: i ? -Math.round(tam * 0.3) : 0 }}
        >
          <AvatarPersona id={p.id} texto={p.texto} tam={tam} titulo={p.texto} />
        </span>
      ))}
      {resto > 0 && (
        <span
          className="grid place-items-center rounded-full border border-line-2 bg-surface-2 text-[10px] font-semibold text-text-2 tabular-nums ring-2 ring-surface"
          style={{ width: tam, height: tam, marginLeft: -Math.round(tam * 0.3) }}
        >
          +{resto}
        </span>
      )}
    </span>
  );
}

/** Logo: casilla lima con check. */
export function Logo({ tam = 32 }: { tam?: number }) {
  return (
    <div
      className="grid shrink-0 place-items-center rounded-[10px] bg-accent text-accent-ink"
      style={{ width: tam, height: tam }}
      aria-hidden
    >
      <Check size={tam * 0.6} strokeWidth={2.8} />
    </div>
  );
}

/** Estado vacío con icono + texto útil. */
export function Vacio({ icono, titulo, texto }: { icono: ReactNode; titulo: string; texto?: string }) {
  return (
    <div className="flex flex-col items-center px-8 py-14 text-center max-lg:[@media(max-height:560px)]:py-6">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-surface-2 text-muted">
        {icono}
      </div>
      <p className="font-semibold text-text">{titulo}</p>
      {texto && <p className="mt-1 max-w-xs text-sm text-muted">{texto}</p>}
    </div>
  );
}

/** Skeleton de tarjetas mientras carga. */
export function EsqueletoTareas() {
  return (
    <div className="flex flex-col gap-2 px-3" aria-label="Cargando">
      {[0, 1, 2].map((i) => (
        <div key={i} className="tarjeta flex gap-3 p-3.5">
          <div className="h-[22px] w-[22px] animate-pulse rounded-[7px] bg-surface-3" />
          <div className="flex-1">
            <div className="h-4 w-2/3 animate-pulse rounded bg-surface-3" />
            <div className="mt-3 h-5 w-1/3 animate-pulse rounded bg-surface-2" />
          </div>
        </div>
      ))}
    </div>
  );
}
