"use client";
import type { Grupo } from "@prodo/core";
import { destinosDeTarea } from "@/lib/listas";

/** <option> para elegir la lista de una tarea, con las listas de cada grupo en su <optgroup>. */
export function OpcionesListas({ grupos }: { grupos: Grupo[] }) {
  return (
    <>
      <option value="">Sin lista</option>
      {destinosDeTarea(grupos).map((b, i) =>
        b.grupo === null ? (
          b.destinos.map((d) => (
            <option key={d.id} value={d.id}>
              {d.nombre}
            </option>
          ))
        ) : (
          <optgroup key={i} label={b.grupo}>
            {b.destinos.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nombre}
              </option>
            ))}
          </optgroup>
        ),
      )}
    </>
  );
}
