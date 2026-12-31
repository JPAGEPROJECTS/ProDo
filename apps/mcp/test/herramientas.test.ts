// Anotaciones de tools/list, sin base de datos: iOS solo actualiza solo el widget con lecturas.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Contexto } from "@prodo/core";
import { describe, expect, it } from "vitest";
import { crearServidorMcp } from "../src/nucleo";

describe("tools/list", () => {
  it("marca las lecturas del widget y describe completar_tarea como escritura", async () => {
    const [deCliente, deServidor] = InMemoryTransport.createLinkedPair();
    await crearServidorMcp({} as Contexto, "").connect(deServidor);
    const cliente = new Client({ name: "prueba", version: "1.0.0" });
    await cliente.connect(deCliente);
    const { tools } = await cliente.listTools();
    const anotaciones = (nombre: string) => tools.find((t) => t.name === nombre)?.annotations;

    for (const nombre of ["buscar_tareas", "listar_grupos", "resumen_widget"]) {
      expect(anotaciones(nombre), nombre).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    }
    expect(anotaciones("completar_tarea")).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
    });
    await cliente.close();
  });
});
