"use client";
// Elegir avatar: personajes de la app, un icono sobre un color, una foto propia o las iniciales.
// Personaje, icono e iniciales se guardan también sin conexión (cola de sinConexion.ts);
// la foto necesita red para subirse.
import type { MapaCompartidos, Perfil } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, Check, ImageUp, Type } from "lucide-react";
import { useRef, useState } from "react";
import {
  borrarFotoAvatar,
  COLORES_AVATAR,
  ICONOS_AVATAR,
  leerAvatar,
  NOMBRE_ICONO,
  PERSONAJES,
  subirFotoAvatar,
  valorIcono,
  valorPersonaje,
  type ColorAvatar,
  type IconoAvatar,
} from "@/lib/avatares";
import { claves, useAccion } from "@/lib/datos";
import { ContenidoAvatar, DibujoPersonaje, ICONOS } from "./AvatarArte";
import { Modal } from "./Modal";
import { colorPersona } from "./ui";

type Pestana = "personajes" | "iconos" | "foto";

const PESTANAS: { id: Pestana; nombre: string }[] = [
  { id: "personajes", nombre: "Personajes" },
  { id: "iconos", nombre: "Iconos" },
  { id: "foto", nombre: "Foto" },
];

export function SelectorAvatar({
  uid,
  nombre,
  actual,
  onCerrar,
}: {
  uid: string;
  nombre: string;
  actual: string | null | undefined;
  onCerrar: () => void;
}) {
  const qc = useQueryClient();
  const accion = useAccion();
  const leido = leerAvatar(actual);
  const [valor, setValor] = useState<string | null>(actual ?? null);
  const [pestana, setPestana] = useState<Pestana>(
    leido.tipo === "icono" ? "iconos" : leido.tipo === "foto" ? "foto" : "personajes",
  );
  const [color, setColor] = useState<ColorAvatar>(leido.tipo === "icono" ? leido.color : "sky");
  const [subiendo, setSubiendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);

  const elegido = leerAvatar(valor);
  const fotoNueva = elegido.tipo === "foto" && valor !== actual ? valor : null;

  async function subir(archivo: File | undefined) {
    if (!archivo) return;
    setError(null);
    if (!navigator.onLine) return setError("Necesitas conexión para subir una foto.");
    setSubiendo(true);
    try {
      // Si ya había subido otra foto en este diálogo sin guardar, se borra
      if (fotoNueva) await borrarFotoAvatar(uid, fotoNueva);
      setValor(await subirFotoAvatar(uid, archivo));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubiendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  async function guardar(nuevo: string | null) {
    setGuardando(true);
    setError(null);
    try {
      await accion("actualizar_perfil", { cambios: { avatar: nuevo } });
      qc.setQueryData<Perfil | null>(claves.perfil, (p) => (p ? { ...p, avatar: nuevo } : p));
      qc.setQueryData<MapaCompartidos>(claves.compartidos, (m) =>
        m ? { ...m, personas: m.personas.map((p) => (p.id === uid ? { ...p, avatar: nuevo } : p)) } : m,
      );
      if (actual !== nuevo) await borrarFotoAvatar(uid, actual);
      if (fotoNueva && fotoNueva !== nuevo) await borrarFotoAvatar(uid, fotoNueva);
      onCerrar();
    } catch (e) {
      const m = (e as Error).message;
      setError(/avatar/i.test(m) && /column|columna/i.test(m) ? "Todavía no se puede guardar el avatar: falta actualizar la base de datos." : m);
    } finally {
      setGuardando(false);
    }
  }

  async function cancelar() {
    if (fotoNueva) await borrarFotoAvatar(uid, fotoNueva);
    onCerrar();
  }

  const seleccion = "ring-2 ring-accent ring-offset-2 ring-offset-[var(--sheet)]";

  return (
    <Modal titulo="Tu avatar" onCerrar={cancelar}>
      <div className="mb-4 flex items-center gap-3.5">
        <ContenidoAvatar avatar={valor} texto={nombre} color={colorPersona(uid)} tam={72} />
        <div className="min-w-0">
          <div className="truncate text-lg font-semibold">{nombre}</div>
          <p className="text-[13px] text-muted">Así te ven en las tareas y listas que compartes.</p>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-1 rounded-[14px] bg-surface-2 p-1" role="tablist" aria-label="Tipo de avatar">
        {PESTANAS.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={pestana === p.id}
            onClick={() => setPestana(p.id)}
            className={`min-h-10 rounded-[10px] text-sm font-semibold transition duration-150 ${
              pestana === p.id ? "bg-surface text-text shadow-[0_0_0_1px_var(--line)]" : "text-muted hover:text-text-2"
            }`}
          >
            {p.nombre}
          </button>
        ))}
      </div>

      {pestana === "personajes" && (
        <div className="grid grid-cols-4 gap-3" role="group" aria-label="Personajes">
          {PERSONAJES.map((p) => {
            const v = valorPersonaje(p.id);
            const on = valor === v;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                aria-label={p.nombre}
                title={p.nombre}
                onClick={() => setValor(v)}
                className={`relative mx-auto block aspect-square w-full max-w-[72px] overflow-hidden rounded-full transition duration-150 hover:scale-[1.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-line motion-reduce:transition-none ${on ? seleccion : ""}`}
              >
                <span className="block h-full w-full [&_svg]:h-full [&_svg]:w-full">
                  <DibujoPersonaje id={p.id} tam={72} />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {pestana === "iconos" && (
        <div className="grid gap-4">
          <div>
            <div className="etiqueta-seccion mb-2">Color</div>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Color del icono">
              {COLORES_AVATAR.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={color === c.id}
                  aria-label={c.nombre}
                  title={c.nombre}
                  onClick={() => {
                    setColor(c.id);
                    if (elegido.tipo === "icono") setValor(valorIcono(elegido.icono, c.id));
                  }}
                  className="grid h-11 w-11 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-line"
                >
                  <span
                    className="grid h-7 w-7 place-items-center rounded-full"
                    style={{ background: `var(--c-${c.id})`, color: "var(--bg)" }}
                  >
                    {color === c.id && <Check size={16} strokeWidth={3} />}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-6 gap-2" role="group" aria-label="Iconos">
            {ICONOS_AVATAR.map((i: IconoAvatar) => {
              const Icono = ICONOS[i];
              const v = valorIcono(i, color);
              const on = valor === v;
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={on}
                  aria-label={NOMBRE_ICONO[i]}
                  title={NOMBRE_ICONO[i]}
                  onClick={() => setValor(v)}
                  className={`grid aspect-square min-h-11 place-items-center rounded-full border transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-line ${on ? seleccion : ""}`}
                  style={{
                    color: `var(--c-${color})`,
                    background: `color-mix(in srgb, var(--c-${color}) 14%, var(--surface))`,
                    borderColor: `color-mix(in srgb, var(--c-${color}) 35%, transparent)`,
                  }}
                >
                  <Icono size={20} strokeWidth={2} />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {pestana === "foto" && (
        <div className="grid justify-items-center gap-3 rounded-[14px] border border-dashed border-line-2 px-4 py-6 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-surface-2 text-text-2">
            <Camera size={22} strokeWidth={1.8} />
          </span>
          <p className="max-w-[30ch] text-sm text-text-2">
            Elige una foto. Se recorta en cuadrado y se guarda pequeña para que cargue rápido.
          </p>
          <button type="button" className="boton-suave" onClick={() => entrada.current?.click()} disabled={subiendo}>
            <ImageUp size={18} strokeWidth={1.8} />
            {subiendo ? "Subiendo…" : elegido.tipo === "foto" ? "Cambiar foto" : "Elegir foto"}
          </button>
          <input
            ref={entrada}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => subir(e.target.files?.[0])}
          />
        </div>
      )}

      {error && (
        <p className="mt-4 rounded-xl bg-overdue-soft px-3 py-2 text-sm text-overdue" role="alert">
          {error}
        </p>
      )}

      <div className="mt-5 flex gap-2">
        <button
          type="button"
          className="boton-suave flex-1"
          onClick={() => guardar(null)}
          disabled={guardando || subiendo}
        >
          <Type size={18} strokeWidth={1.8} />
          Usar iniciales
        </button>
        <button
          type="button"
          className="boton-primario flex-1"
          onClick={() => guardar(valor)}
          disabled={guardando || subiendo || valor === (actual ?? null)}
        >
          <Check size={18} strokeWidth={2} />
          {guardando ? "Guardando…" : "Guardar"}
        </button>
      </div>
    </Modal>
  );
}
