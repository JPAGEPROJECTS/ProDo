"use client";
import { buscarPerfiles } from "@prodo/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { nombreDe } from "@/lib/compartidas";
import { claves, useAccion } from "@/lib/datos";
import { useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Modal } from "./Modal";
import { AvatarPersona } from "./ui";

type Destino = { grupo_id: string } | { tarea_id: string };
interface Compartido {
  id: string;
  rol: "lector" | "editor";
  usuario_id: string;
  perfil: { correo: string; nombre: string | null } | null;
}

export function DialogoCompartir({
  destino,
  nombre,
  onCerrar,
}: {
  destino: Destino;
  nombre: string;
  onCerrar: () => void;
}) {
  const accion = useAccion();
  const qc = useQueryClient();
  const { sesion } = useSesion();
  const yo = sesion?.user;
  const clave = ["compartidos", JSON.stringify(destino)];
  const { data: lista = [] } = useQuery({
    queryKey: clave,
    queryFn: () => accion<Compartido[]>("ver_compartidos", destino),
  });
  const [texto, setTexto] = useState("");
  const [sugerencias, setSugerencias] = useState<
    { id: string; correo: string; nombre: string | null; usuario: string | null }[]
  >([]);
  const [rol, setRol] = useState<"lector" | "editor">("editor");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      buscarPerfiles(supabase(), texto)
        .then(setSugerencias)
        .catch(() => setSugerencias([]));
    }, 250);
    return () => clearTimeout(t);
  }, [texto]);

  async function ejecutar(nombreAccion: string, args: Record<string, unknown>) {
    setError(null);
    try {
      await accion(nombreAccion, { ...destino, ...args });
      qc.invalidateQueries({ queryKey: clave });
      // Avatares en las filas y la vista "Compartidas"
      qc.invalidateQueries({ queryKey: claves.compartidos });
      qc.invalidateQueries({ queryKey: claves.tareas("v:compartidas") });
      setTexto("");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Modal titulo={`Compartir "${nombre}"`} onCerrar={onCerrar}>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (texto.trim().length >= 3) ejecutar("compartir", { correo: texto.trim(), rol });
        }}
      >
        <div className="flex gap-2">
          <input
            className="campo"
            type="text"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            placeholder="Correo o @usuario"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            list="sugerencias-perfiles"
          />
          <select
            className="campo !w-28 shrink-0"
            value={rol}
            onChange={(e) => setRol(e.target.value as "lector" | "editor")}
          >
            <option value="editor">Editor</option>
            <option value="lector">Lector</option>
          </select>
        </div>
        {sugerencias.length > 0 && texto.trim().length >= 2 && (
          <ul className="tarjeta overflow-hidden">
            {sugerencias.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition hover:bg-surface-2"
                  onClick={() => ejecutar("compartir", { correo: p.correo, rol })}
                >
                  <AvatarPersona id={p.id} texto={p.nombre ?? p.correo} tam={28} />
                  <span className="min-w-0 flex-1 truncate">
                    <b className="font-semibold">{p.nombre ?? p.correo}</b>{" "}
                    <span className="text-muted">{p.usuario ? `@${p.usuario} · ` : ""}{p.correo}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button className="boton-primario" disabled={texto.trim().length < 3}>
          Compartir
        </button>
        <p className="text-xs text-muted">
          La persona debe haber entrado a ProDo al menos una vez. Si compartes un grupo, verá todo
          lo que tiene adentro.
        </p>
      </form>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      <h3 className="etiqueta-seccion mt-5 mb-2.5">Con acceso</h3>
      <ul className="tarjeta flex flex-col px-3">
        {yo && (
          <li className="flex min-h-12 items-center gap-2.5 text-sm">
            <AvatarPersona id={yo.id} texto={yo.email ?? "Tú"} tam={30} />
            <span className="min-w-0 flex-1 truncate">
              Tú <span className="text-muted">· {yo.email}</span>
            </span>
            <span className="etiqueta-seccion !mb-0">Dueño</span>
          </li>
        )}
        {lista.map((c) => (
          <li key={c.id} className="flex min-h-12 items-center gap-2.5 border-t border-line text-sm">
            <AvatarPersona
              id={c.usuario_id}
              texto={c.perfil?.nombre ?? c.perfil?.correo ?? "?"}
              tam={30}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">
                {nombreDe(c.perfil ? { id: c.usuario_id, usuario: null, ...c.perfil } : null)}
              </span>
              {c.perfil?.nombre && (
                <span className="block truncate text-xs text-muted">{c.perfil.correo}</span>
              )}
            </span>
            <select
              className="h-11 shrink-0 rounded-lg border sm:h-9 border-line-2 bg-surface-2 px-2 text-[13px] text-text-2"
              aria-label="Permiso"
              value={c.rol}
              onChange={(e) => ejecutar("compartir", { correo: c.usuario_id, rol: e.target.value })}
            >
              <option value="editor">Editor</option>
              <option value="lector">Lector</option>
            </select>
            <button
              className="-mr-2 grid h-11 w-11 place-items-center rounded-[10px] text-danger transition-colors duration-150 hover:bg-surface-2"
              aria-label="Quitar acceso"
              onClick={() => {
                if (confirm(`¿Quitarle el acceso a ${c.perfil?.correo ?? "esta persona"}?`)) {
                  ejecutar("dejar_de_compartir", { correo: c.usuario_id });
                }
              }}
            >
              <X size={16} strokeWidth={2} />
            </button>
          </li>
        ))}
      </ul>
      {lista.length === 0 && (
        <div className="mt-3 flex items-start gap-2.5 px-1 text-sm text-muted">
          <UserPlus size={18} strokeWidth={1.8} className="mt-px shrink-0" aria-hidden />
          <p>
            Todavía no lo compartiste con nadie. Escribe un correo o @usuario arriba: verá los cambios al
            momento y, si alguien lo completa, se marca para todos.
          </p>
        </div>
      )}
      <p className="mt-3 px-1 text-xs text-muted">
        Editor: puede cambiar y completar. Lector: solo puede verlo.
      </p>
    </Modal>
  );
}
