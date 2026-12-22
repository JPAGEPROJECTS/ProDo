"use client";
// Dibujo de un avatar: personaje, icono sobre color, foto o iniciales. Lo usan AvatarPersona y
// Avatar (ui.tsx) y el selector de Ajustes. Los personajes son ilustraciones propias en SVG
// (64×64, con su fondo), para que se vean igual en cualquier tema.
import {
  Anchor, Bike, BookOpen, Camera, Cloud, Code2, Coffee, Dumbbell, Flame, Flower2, Gamepad2, Ghost,
  Heart, Leaf, Moon, Mountain, Music, Palette, PawPrint, Plane, Rocket, Star, Sun, Zap,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { leerAvatar, type IconoAvatar, type IdPersonaje } from "@/lib/avatares";

export const ICONOS: Record<IconoAvatar, LucideIcon> = {
  estrella: Star, corazon: Heart, hoja: Leaf, llama: Flame, rayo: Zap, cohete: Rocket,
  cafe: Coffee, musica: Music, camara: Camera, libro: BookOpen, bici: Bike, paleta: Palette,
  sol: Sun, luna: Moon, nube: Cloud, montana: Mountain, ancla: Anchor, fantasma: Ghost,
  mando: Gamepad2, codigo: Code2, pesa: Dumbbell, avion: Plane, flor: Flower2, huella: PawPrint,
};

const TINTA = "#24222b";
const BLANCO = "#fbfaf6";
const ROSA = "#f2a7b8";

function Ojos({ y, dx = 8, r = 2.6, color = TINTA }: { y: number; dx?: number; r?: number; color?: string }) {
  return (
    <>
      <circle cx={32 - dx} cy={y} r={r} fill={color} />
      <circle cx={32 + dx} cy={y} r={r} fill={color} />
      <circle cx={32 - dx + r * 0.35} cy={y - r * 0.35} r={r * 0.3} fill={BLANCO} />
      <circle cx={32 + dx + r * 0.35} cy={y - r * 0.35} r={r * 0.3} fill={BLANCO} />
    </>
  );
}

function Mejillas({ y, dx = 13 }: { y: number; dx?: number }) {
  return (
    <>
      <ellipse cx={32 - dx} cy={y} rx={3.2} ry={2} fill={ROSA} opacity={0.55} />
      <ellipse cx={32 + dx} cy={y} rx={3.2} ry={2} fill={ROSA} opacity={0.55} />
    </>
  );
}

function Bigotes({ y }: { y: number }) {
  return (
    <g stroke={TINTA} strokeWidth={1.1} strokeLinecap="round" opacity={0.7}>
      <path d={`M20 ${y} L10 ${y - 2}`} />
      <path d={`M20 ${y + 2.5} L10 ${y + 4.5}`} />
      <path d={`M44 ${y} L54 ${y - 2}`} />
      <path d={`M44 ${y + 2.5} L54 ${y + 4.5}`} />
    </g>
  );
}

const ARTE: Record<IdPersonaje, { fondo: string; dibujo: ReactNode }> = {
  zorro: {
    fondo: "#f6dcc0",
    dibujo: (
      <>
        <path d="M11 12 L27 21 L16 32Z M53 12 L37 21 L48 32Z" fill="#e0743a" />
        <path d="M14 16 L23 21 L17 27Z M50 16 L41 21 L47 27Z" fill="#fbe1cc" />
        <ellipse cx={32} cy={38} rx={20} ry={17} fill="#e0743a" />
        <path d="M14 39 Q32 30 50 39 Q42 55 32 55 Q22 55 14 39Z" fill={BLANCO} />
        <Ojos y={35} dx={9} />
        <circle cx={32} cy={46} r={2.8} fill={TINTA} />
      </>
    ),
  },
  gato: {
    fondo: "#d9e7f1",
    dibujo: (
      <>
        <path d="M13 13 L27 22 L16 33Z M51 13 L37 22 L48 33Z" fill="#8e8b99" />
        <path d="M16 18 L23 22 L18 27Z M48 18 L41 22 L46 27Z" fill={ROSA} />
        <ellipse cx={32} cy={39} rx={19} ry={17} fill="#8e8b99" />
        <ellipse cx={32} cy={46} rx={8} ry={5.5} fill="#c9c6d2" />
        <Ojos y={37} dx={8} r={2.8} color="#2f5d3a" />
        <path d="M30 43 L34 43 L32 45.5Z" fill="#e07a8f" />
        <Bigotes y={45} />
      </>
    ),
  },
  oso: {
    fondo: "#ece0cc",
    dibujo: (
      <>
        <circle cx={17} cy={22} r={7} fill="#8a5a3b" />
        <circle cx={47} cy={22} r={7} fill="#8a5a3b" />
        <circle cx={17} cy={22} r={3.5} fill="#c49470" />
        <circle cx={47} cy={22} r={3.5} fill="#c49470" />
        <circle cx={32} cy={38} r={18} fill="#8a5a3b" />
        <ellipse cx={32} cy={45} rx={8.5} ry={6.5} fill="#dcb892" />
        <Ojos y={35} dx={8} />
        <ellipse cx={32} cy={42.5} rx={3.2} ry={2.2} fill={TINTA} />
        <path d="M32 44.5 L32 47 M29.5 48 Q32 49.5 34.5 48" stroke={TINTA} strokeWidth={1.2} fill="none" strokeLinecap="round" />
      </>
    ),
  },
  panda: {
    fondo: "#dcebdd",
    dibujo: (
      <>
        <circle cx={17} cy={22} r={7} fill={TINTA} />
        <circle cx={47} cy={22} r={7} fill={TINTA} />
        <circle cx={32} cy={38} r={18} fill={BLANCO} />
        <ellipse cx={24} cy={37} rx={5} ry={6.5} fill={TINTA} transform="rotate(-20 24 37)" />
        <ellipse cx={40} cy={37} rx={5} ry={6.5} fill={TINTA} transform="rotate(20 40 37)" />
        <circle cx={24.5} cy={36.5} r={2} fill={BLANCO} />
        <circle cx={39.5} cy={36.5} r={2} fill={BLANCO} />
        <ellipse cx={32} cy={44} rx={2.8} ry={1.9} fill={TINTA} />
        <Mejillas y={46} dx={12} />
      </>
    ),
  },
  buho: {
    fondo: "#e6def0",
    dibujo: (
      <>
        <path d="M14 15 L25 24 L14 29Z M50 15 L39 24 L50 29Z" fill="#7a5f4c" />
        <ellipse cx={32} cy={39} rx={19} ry={20} fill="#8b6f5a" />
        <ellipse cx={32} cy={50} rx={11} ry={8} fill="#c9ad8f" />
        <circle cx={24} cy={34} r={8} fill="#f3e8d8" />
        <circle cx={40} cy={34} r={8} fill="#f3e8d8" />
        <circle cx={24} cy={34} r={3.6} fill={TINTA} />
        <circle cx={40} cy={34} r={3.6} fill={TINTA} />
        <circle cx={25.2} cy={32.8} r={1.1} fill={BLANCO} />
        <circle cx={41.2} cy={32.8} r={1.1} fill={BLANCO} />
        <path d="M29.5 40 L34.5 40 L32 45Z" fill="#e8a23a" />
      </>
    ),
  },
  rana: {
    fondo: "#dff1e7",
    dibujo: (
      <>
        <circle cx={21} cy={25} r={8} fill="#5bb06a" />
        <circle cx={43} cy={25} r={8} fill="#5bb06a" />
        <ellipse cx={32} cy={41} rx={21} ry={15} fill="#5bb06a" />
        <circle cx={21} cy={25} r={5} fill={BLANCO} />
        <circle cx={43} cy={25} r={5} fill={BLANCO} />
        <circle cx={21.5} cy={25.5} r={2.6} fill={TINTA} />
        <circle cx={42.5} cy={25.5} r={2.6} fill={TINTA} />
        <path d="M21 44 Q32 52 43 44" stroke={TINTA} strokeWidth={2} fill="none" strokeLinecap="round" />
        <Mejillas y={43} dx={15} />
      </>
    ),
  },
  pinguino: {
    fondo: "#d8e8f5",
    dibujo: (
      <>
        <ellipse cx={32} cy={38} rx={19} ry={19} fill="#2b2d3a" />
        <circle cx={26} cy={38} r={8} fill={BLANCO} />
        <circle cx={38} cy={38} r={8} fill={BLANCO} />
        <ellipse cx={32} cy={45} rx={11} ry={8} fill={BLANCO} />
        <Ojos y={37} dx={6} r={2.4} />
        <path d="M28.5 42.5 L35.5 42.5 L32 47.5Z" fill="#f2a33a" />
        <Mejillas y={44} dx={11} />
      </>
    ),
  },
  conejo: {
    fondo: "#f6e2e7",
    dibujo: (
      <>
        <ellipse cx={24} cy={16} rx={5} ry={13} fill="#efebe4" />
        <ellipse cx={40} cy={16} rx={5} ry={13} fill="#efebe4" />
        <ellipse cx={24} cy={17} rx={2.4} ry={9} fill={ROSA} />
        <ellipse cx={40} cy={17} rx={2.4} ry={9} fill={ROSA} />
        <circle cx={32} cy={41} r={16} fill="#efebe4" />
        <Ojos y={39} dx={6.5} />
        <path d="M30 44 L34 44 L32 46.5Z" fill="#e07a8f" />
        <path d="M32 46.5 L32 48.5" stroke={TINTA} strokeWidth={1.1} strokeLinecap="round" />
        <Mejillas y={45} dx={11} />
      </>
    ),
  },
  koala: {
    fondo: "#e2e7ed",
    dibujo: (
      <>
        <circle cx={15} cy={27} r={10} fill="#9aa0aa" />
        <circle cx={49} cy={27} r={10} fill="#9aa0aa" />
        <circle cx={15} cy={27} r={5.5} fill="#ebe4df" />
        <circle cx={49} cy={27} r={5.5} fill="#ebe4df" />
        <circle cx={32} cy={38} r={17} fill="#9aa0aa" />
        <Ojos y={35} dx={8} r={2.4} />
        <ellipse cx={32} cy={42} rx={4.6} ry={6} fill="#2e2c33" />
        <Mejillas y={44} dx={12} />
      </>
    ),
  },
  leon: {
    fondo: "#f7e8c9",
    dibujo: (
      <>
        <circle cx={32} cy={36} r={24} fill="#c9782e" />
        <circle cx={21} cy={25} r={4.5} fill="#f0b95a" />
        <circle cx={43} cy={25} r={4.5} fill="#f0b95a" />
        <circle cx={32} cy={38} r={15} fill="#f0b95a" />
        <ellipse cx={32} cy={44} rx={7} ry={5} fill="#fbe4b4" />
        <Ojos y={36} dx={6} r={2.3} />
        <path d="M29.5 41 L34.5 41 L32 44Z" fill="#6b3d1e" />
      </>
    ),
  },
  mapache: {
    fondo: "#e8e5ef",
    dibujo: (
      <>
        <path d="M13 15 L26 22 L17 32Z M51 15 L38 22 L47 32Z" fill="#7d7988" />
        <ellipse cx={32} cy={38} rx={20} ry={17} fill="#9c98a6" />
        <ellipse cx={32} cy={36} rx={17} ry={6.5} fill="#2e2c33" />
        <circle cx={24} cy={36} r={3.2} fill={BLANCO} />
        <circle cx={40} cy={36} r={3.2} fill={BLANCO} />
        <circle cx={24.4} cy={36.2} r={1.8} fill={TINTA} />
        <circle cx={39.6} cy={36.2} r={1.8} fill={TINTA} />
        <ellipse cx={32} cy={46} rx={8} ry={5.5} fill="#f2efea" />
        <ellipse cx={32} cy={43.5} rx={2.6} ry={1.8} fill={TINTA} />
      </>
    ),
  },
  ballena: {
    fondo: "#d5eef3",
    dibujo: (
      <>
        <path d="M32 21 L32 15 M32 17 Q27 12 24 14 M32 17 Q37 12 40 14" stroke="#4d8fc9" strokeWidth={2} fill="none" strokeLinecap="round" />
        <ellipse cx={32} cy={40} rx={22} ry={15} fill="#4d8fc9" />
        <ellipse cx={32} cy={47} rx={15} ry={6.5} fill="#cfe6f5" />
        <Ojos y={37} dx={8} r={2.4} />
        <path d="M27 42 Q32 45.5 37 42" stroke={TINTA} strokeWidth={1.6} fill="none" strokeLinecap="round" />
        <Mejillas y={42} dx={13} />
      </>
    ),
  },
  pollito: {
    fondo: "#fbf0d0",
    dibujo: (
      <>
        <path d="M29 21 Q30 14 33 19 Q35 13 36 21" stroke="#e0a91f" strokeWidth={2} fill="none" strokeLinecap="round" />
        <circle cx={32} cy={39} r={18} fill="#f5c53a" />
        <Ojos y={36} dx={6.5} />
        <path d="M28 41 L36 41 L32 46Z" fill="#e8792e" />
        <Mejillas y={42} dx={12} />
      </>
    ),
  },
  raton: {
    fondo: "#eee7de",
    dibujo: (
      <>
        <circle cx={16} cy={25} r={9} fill="#b7afa6" />
        <circle cx={48} cy={25} r={9} fill="#b7afa6" />
        <circle cx={16} cy={25} r={5} fill={ROSA} />
        <circle cx={48} cy={25} r={5} fill={ROSA} />
        <ellipse cx={32} cy={41} rx={16} ry={15} fill="#b7afa6" />
        <Ojos y={39} dx={6} r={2.4} />
        <circle cx={32} cy={45} r={2.2} fill="#e07a8f" />
        <Bigotes y={46} />
      </>
    ),
  },
  perro: {
    fondo: "#e6eedd",
    dibujo: (
      <>
        <ellipse cx={16} cy={34} rx={6} ry={12} fill="#7a5338" transform="rotate(18 16 34)" />
        <ellipse cx={48} cy={34} rx={6} ry={12} fill="#7a5338" transform="rotate(-18 48 34)" />
        <ellipse cx={32} cy={37} rx={16} ry={17} fill="#d9a066" />
        <ellipse cx={32} cy={46} rx={8.5} ry={6.5} fill="#f5e1c3" />
        <Ojos y={35} dx={6.5} />
        <ellipse cx={32} cy={43} rx={3.4} ry={2.5} fill={TINTA} />
        <path d="M30 48.5 Q32 52.5 34 48.5Z" fill="#e07a8f" />
      </>
    ),
  },
  tigre: {
    fondo: "#f8e4d0",
    dibujo: (
      <>
        <circle cx={18} cy={23} r={6} fill="#ee8a35" />
        <circle cx={46} cy={23} r={6} fill="#ee8a35" />
        <circle cx={18} cy={23} r={3} fill="#fbe1cc" />
        <circle cx={46} cy={23} r={3} fill="#fbe1cc" />
        <ellipse cx={32} cy={38} rx={19} ry={17} fill="#ee8a35" />
        <g stroke={TINTA} strokeWidth={2} strokeLinecap="round">
          <path d="M32 22 L32 27 M26.5 23 L28 27.5 M37.5 23 L36 27.5" />
          <path d="M13.5 36 L19 37 M13.5 41 L19 40.5 M50.5 36 L45 37 M50.5 41 L45 40.5" />
        </g>
        <ellipse cx={32} cy={45} rx={8} ry={6} fill={BLANCO} />
        <Ojos y={35} dx={7} r={2.4} color="#2f4a1f" />
        <path d="M29.5 41.5 L34.5 41.5 L32 44.5Z" fill="#c2566a" />
      </>
    ),
  },
};

/** Ilustración de un personaje, en un cuadrado de `tam` px (el contenedor lo recorta). */
export function DibujoPersonaje({ id, tam }: { id: IdPersonaje; tam: number }) {
  const a = ARTE[id];
  return (
    <svg viewBox="0 0 64 64" width={tam} height={tam} aria-hidden focusable="false">
      <rect width={64} height={64} fill={a.fondo} />
      {a.dibujo}
    </svg>
  );
}

/** Iniciales de un nombre o correo ("Ana Pérez" → "AP", "ana.perez@x.com" → "AP"). */
export function iniciales(texto: string) {
  const base = texto.split("@")[0].replace(/[._-]+/g, " ").trim();
  const partes = base.split(/\s+/).filter(Boolean);
  const ini =
    partes.length > 1 ? partes[0][0] + partes[1][0] : (partes[0] ?? "?").slice(0, 2);
  return ini.toUpperCase();
}

/**
 * Contenido de un avatar dentro de un contenedor de `tam` px. `color` es el color de la persona
 * (var(--c-…)) para iniciales; `forma` solo cambia el radio.
 */
export function ContenidoAvatar({
  avatar,
  texto,
  color,
  tam,
  forma = "circulo",
}: {
  avatar: string | null | undefined;
  texto: string;
  color: string;
  tam: number;
  forma?: "circulo" | "cuadrado";
}) {
  const [rota, setRota] = useState<string | null>(null);
  const a = leerAvatar(avatar);
  const radio = forma === "circulo" ? "9999px" : `${Math.round(tam * 0.3)}px`;
  const base = { width: tam, height: tam, borderRadius: radio } as const;

  if (a.tipo === "personaje")
    return (
      <span className="block shrink-0 overflow-hidden" style={base} aria-hidden>
        <DibujoPersonaje id={a.id} tam={tam} />
      </span>
    );
  if (a.tipo === "foto" && rota !== a.url)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- foto pública de Storage, tamaño fijo
      <img
        src={a.url}
        alt=""
        width={tam}
        height={tam}
        loading="lazy"
        decoding="async"
        onError={() => setRota(a.url)}
        className="block shrink-0 bg-surface-2 object-cover"
        style={base}
      />
    );
  if (a.tipo === "icono") {
    const Icono = ICONOS[a.icono];
    const c = `var(--c-${a.color})`;
    return (
      <span
        className="grid shrink-0 place-items-center border"
        style={{
          ...base,
          color: c,
          background: `color-mix(in srgb, ${c} 18%, var(--surface))`,
          borderColor: `color-mix(in srgb, ${c} 45%, transparent)`,
        }}
        aria-hidden
      >
        <Icono size={Math.max(10, Math.round(tam * 0.52))} strokeWidth={2} />
      </span>
    );
  }
  return (
    <span
      className="grid shrink-0 place-items-center border font-bold tracking-[0.02em]"
      style={{
        ...base,
        fontSize: Math.max(9, Math.round(tam * 0.4)),
        color,
        background: `color-mix(in srgb, ${color} 16%, var(--surface))`,
        borderColor: `color-mix(in srgb, ${color} 45%, transparent)`,
      }}
      aria-hidden
    >
      {iniciales(texto)}
    </span>
  );
}
