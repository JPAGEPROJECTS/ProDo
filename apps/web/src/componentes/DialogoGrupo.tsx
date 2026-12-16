"use client";
import { TIPOS_GRUPO, type Color, type Grupo, type TipoGrupo } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { Archive, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { claves, useAccion } from "@/lib/datos";
import { navegar } from "@/lib/ruta";
import { useSesion } from "@/lib/sesion";
import { DialogoCompartir } from "./DialogoCompartir";
import { Modal } from "./Modal";
import { SelectorColor } from "./SelectorColor";
import { SelectorFondo } from "./SelectorFondo";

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
  const [fondo, setFondo] = useState<string | null>(grupo?.fondo ?? null);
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
              ? accion("editar_grupo", { id: grupo.id, ...datos, icono: icono.trim() || null, fondo })
              : accion<Grupo>("crear_grupo", { ...datos, padre_id: padreId ?? undefined }).then(
                  (g) => navegar({ grupo: g.id }),
                ),
          );
        }}
      >
        <div className="flex gap-2">
          <input
            className="campo w-16 text-center"
            placeholder="Ícono"
            maxLength={4}
            value={icono}
            onChange={(e) => setIcono(e.target.value)}
            aria-label="Ícono (opcional, un emoji)"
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
        <div className="etiqueta-seccion -mb-2">Tipo</div>
        <div className="flex flex-wrap gap-2">
          {TIPOS_GRUPO.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTipo(t)}
              aria-pressed={tipo === t}
              className={`inline-flex h-[34px] items-center rounded-[10px] border px-3 text-[13px] font-medium transition ${tipo === t ? "border-accent-line bg-accent-soft text-accent-text" : "border-line-2 bg-surface-2 text-text-2"}`}
            >
              {NOMBRE_TIPO[t]}
            </button>
          ))}
        </div>
        <div className="etiqueta-seccion -mb-2">Color</div>
        <SelectorColor valor={color} onCambio={setColor} />
        {grupo && (
          <>
            <div className="etiqueta-seccion -mb-2">Fondo del grupo</div>
            <SelectorFondo valor={fondo} onCambio={setFondo} textoVacio="Usar el general" />
            <p className="-mt-2 text-xs text-muted">
              Se ve solo dentro de este grupo. Para Hoy y las demás vistas, elige el fondo en Ajustes → Fondo.
            </p>
          </>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="boton-primario h-[50px]">{grupo ? "Guardar" : "Crear grupo"}</button>
        {grupo && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            {esDueno && (
              <button type="button" className="boton-suave" onClick={() => setCompartir(true)}>
                <Users size={16} strokeWidth={2} /> Compartir
              </button>
            )}
            <button
              type="button"
              className="boton-suave"
              onClick={() =>
                hacer(async () => {
                  await accion("archivar_grupo", { id: grupo.id, archivado: true });
                  navegar({ vista: "hoy" });
                })
              }
            >
              <Archive size={16} strokeWidth={2} /> Archivar
            </button>
            {esDueno && (
              <button
                type="button"
                className="boton-peligro"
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
                <Trash2 size={16} strokeWidth={2} /> Borrar
              </button>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}
