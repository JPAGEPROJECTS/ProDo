"use client";
// Tarjeta de perfil en Ajustes: nombre visible y nombre de usuario (@usuario), editables.
import { actualizarPerfil, usuarioDisponible, type Perfil } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { AtSign, Camera, Check, Pencil } from "lucide-react";
import { useState } from "react";
import { claves } from "@/lib/datos";
import { supabase } from "@/lib/supabase";
import { SelectorAvatar } from "./SelectorAvatar";
import { Avatar } from "./ui";

const PATRON_USUARIO = /^[a-z0-9_.]{3,30}$/;

/** Sugiere un usuario a partir del nombre o del correo: "Ana Pérez" → "ana.perez". */
export function sugerirUsuario(base: string) {
  return base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, ".")
    .replace(/[^a-z0-9_.]/g, "")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.|\.$/g, "")
    .slice(0, 30);
}

export function AjustesPerfil({
  uid,
  correo,
  perfil,
}: {
  uid: string;
  correo: string;
  perfil: Perfil | null | undefined;
}) {
  const qc = useQueryClient();
  const nombreActual = perfil?.nombre || correo.split("@")[0];
  const usuarioActual = perfil?.usuario ?? null;
  const [editando, setEditando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [usuario, setUsuario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [eligiendoAvatar, setEligiendoAvatar] = useState(false);

  function abrir() {
    setNombre(nombreActual);
    setUsuario(usuarioActual ?? sugerirUsuario(perfil?.nombre || correo.split("@")[0]));
    setError(null);
    setEditando(true);
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const n = nombre.trim();
    const u = usuario.trim().replace(/^@/, "").toLowerCase();
    if (!n) return setError("Escribe tu nombre.");
    if (!PATRON_USUARIO.test(u))
      return setError("El usuario lleva de 3 a 30 letras minúsculas, números, punto o guion bajo.");
    setGuardando(true);
    setError(null);
    try {
      const cliente = supabase();
      if (u !== usuarioActual && !(await usuarioDisponible(cliente, u, uid))) {
        setError(`@${u} ya está en uso. Prueba con otro.`);
        return;
      }
      const nuevo = await actualizarPerfil(cliente, uid, { nombre: n, usuario: u });
      qc.setQueryData(claves.perfil, nuevo);
      setEditando(false);
    } catch (err) {
      const m = (err as Error).message;
      setError(
        /duplicate|unique/i.test(m)
          ? `@${u} ya está en uso. Prueba con otro.`
          : /usuario/i.test(m) && /column|columna/i.test(m)
            ? "Todavía no se puede guardar el usuario: falta actualizar la base de datos."
            : navigator.onLine
              ? m
              : "Necesitas conexión para cambiar tu perfil.",
      );
    } finally {
      setGuardando(false);
    }
  }

  if (!editando) {
    return (
      <div className="flex min-h-[68px] items-center gap-3 px-3.5 py-2">
        <button
          type="button"
          className="relative -m-1 rounded-[14px] p-1 transition duration-150 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-line"
          onClick={() => setEligiendoAvatar(true)}
          aria-label="Cambiar avatar"
          title="Cambiar avatar"
        >
          <Avatar texto={nombreActual} avatar={perfil?.avatar} tam={44} />
          <span
            className="absolute -right-0.5 -bottom-0.5 grid h-5 w-5 place-items-center rounded-full border-2 border-surface bg-text text-bg"
            aria-hidden
          >
            <Camera size={11} strokeWidth={2.4} />
          </span>
        </button>
        {eligiendoAvatar && (
          <SelectorAvatar
            uid={uid}
            nombre={nombreActual}
            actual={perfil?.avatar}
            onCerrar={() => setEligiendoAvatar(false)}
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{nombreActual}</div>
          <div className="truncate text-[13px] text-muted">
            {usuarioActual ? (
              <span className="font-medium text-text-2">@{usuarioActual}</span>
            ) : (
              <button
                className="font-medium text-accent-text underline-offset-2 hover:underline"
                onClick={abrir}
              >
                Elige tu nombre de usuario
              </button>
            )}
            {" · "}
            {correo}
          </div>
        </div>
        <button className="boton-icono" aria-label="Editar perfil" onClick={abrir}>
          <Pencil size={18} strokeWidth={1.8} />
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={guardar} className="grid gap-3 p-3.5">
      <label className="grid gap-1">
        <span className="text-xs font-medium text-muted">Nombre</span>
        <input
          className="campo"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          maxLength={80}
          autoComplete="name"
        />
      </label>
      <label className="grid gap-1">
        <span className="text-xs font-medium text-muted">Nombre de usuario</span>
        <span className="relative block">
          <AtSign
            size={16}
            strokeWidth={2}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <input
            className="campo !pl-9"
            value={usuario}
            onChange={(e) => setUsuario(e.target.value.toLowerCase().replace(/\s/g, ""))}
            maxLength={30}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-describedby="ayuda-usuario"
          />
        </span>
        <span id="ayuda-usuario" className="text-xs text-muted">
          Con él te encuentran para compartir y asignarte tareas.
        </span>
      </label>
      {error && (
        <p className="rounded-xl bg-overdue-soft px-3 py-2 text-sm text-overdue" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" className="boton-suave flex-1" onClick={() => setEditando(false)}>
          Cancelar
        </button>
        <button className="boton-primario flex-1" disabled={guardando}>
          <Check size={18} strokeWidth={2} />
          {guardando ? "Guardando…" : "Guardar"}
        </button>
      </div>
    </form>
  );
}
