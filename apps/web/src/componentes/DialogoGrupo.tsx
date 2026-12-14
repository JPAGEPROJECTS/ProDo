"use client";
import { TIPOS_GRUPO, type Color, type Grupo, type TipoGrupo } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { claves, useAccion } from "@/lib/datos";
import { navegar } from "@/lib/ruta";
import { useSesion } from "@/lib/sesion";
import { DialogoCompartir } from "./DialogoCompartir";
import { Modal } from "./Modal";
import { SelectorColor } from "./SelectorColor";

const NOMBRE_TIPO: Record<TipoGrupo, string> = {
  espacio: "Espacio",
  proyecto: "Proyecto",
  lista: "Lista",
  seccion: "Sección",
};

export function DialogoGrupo({
  grupo,
  padreId,
  onCerrar,
}: {
  grupo: Grupo | null;
  padreId: string | null;
  onCerrar: () => void;
}) {
  const accion = useAccion();
  const qc = useQueryClient();
  const { sesion } = useSesion();
  const [nombre, setNombre] = useState(grupo?.nombre ?? "");
  const [tipo, setTipo] = useState<TipoGrupo>(grupo?.tipo ?? (padreId ? "lista" : "proyecto"));
  const [color, setColor] = useState<Color>(grupo?.color ?? "ninguno");
  const [icono, setIcono] = useState(grupo?.icono ?? "");
  const [error, setError] = useState<string | null>(null);
  const [compartir, setCompartir] = useState(false);
  const esDueno = !grupo || grupo.dueno_id === sesion?.user.id;

  async function hacer(f: () => Promise<unknown>) {
    setError(null);
    try {
      await f();
      qc.invalidateQueries({ queryKey: claves.grupos });
      onCerrar();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (compartir && grupo) {
    return (
      <DialogoCompartir
        destino={{ grupo_id: grupo.id }}
        nombre={grupo.nombre}
        onCerrar={() => setCompartir(false)}
      />
    );
  }

  return (
    <Modal titulo={grupo ? "Editar grupo" : "Nuevo grupo"} onCerrar={onCerrar}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const datos = { nombre: nombre.trim(), tipo, color, icono: icono.trim() || undefined };
          hacer(() =>
            grupo
              ? accion("editar_grupo", { id: grupo.id, ...datos, icono: icono.trim() || null })
              : accion<Grupo>("crear_grupo", { ...datos, padre_id: padreId ?? undefined }).then(
                  (g) => navegar({ grupo: g.id }),
                ),
          );
        }}
      >
        <div className="flex gap-2">
          <input
            className="campo w-16 text-center"
            placeholder="🙂"
            maxLength={4}
            value={icono}
            onChange={(e) => setIcono(e.target.value)}
            aria-label="Ícono (emoji)"
          />
          <input
            className="campo"
            autoFocus
            required
            placeholder="Nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {TIPOS_GRUPO.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTipo(t)}
              className={`rounded-full px-3 py-1 text-sm ${tipo === t ? "bg-indigo-600 text-white" : "bg-zinc-100 dark:bg-zinc-800"}`}
            >
              {NOMBRE_TIPO[t]}
            </button>
          ))}
        </div>
        <SelectorColor valor={color} onCambio={setColor} />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="boton-primario">{grupo ? "Guardar" : "Crear"}</button>
        {grupo && (
          <div className="flex flex-wrap gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            {esDueno && (
              <button type="button" className="boton-suave" onClick={() => setCompartir(true)}>
                👥 Compartir
              </button>
            )}
            <button
              type="button"
              className="boton-suave"
              onClick={() =>
                hacer(() => accion("archivar_grupo", { id: grupo.id, archivado: true }))
              }
            >
              🗄️ Archivar
            </button>
            {esDueno && (
              <button
                type="button"
                className="boton-suave text-red-600!"
                onClick={() => {
                  if (
                    confirm(
                      `¿Borrar "${grupo.nombre}" y sus subgrupos? Las tareas quedarán sin grupo.`,
                    )
                  ) {
                    hacer(async () => {
                      await accion("borrar_grupo", { id: grupo.id });
                      navegar({ vista: "hoy" });
                    });
                  }
                }}
              >
                🗑️ Borrar
              </button>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}
