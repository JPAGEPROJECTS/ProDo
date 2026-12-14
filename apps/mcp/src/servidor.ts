// Adaptador Node (http.IncomingMessage → Request estándar) para el servidor local y las pruebas.
import type { IncomingMessage, ServerResponse } from "node:http";
import { manejarPeticion } from "./nucleo";

export { crearServidorMcp, manejarPeticion, metadatosRecurso } from "./nucleo";

export async function manejar(req: IncomingMessage, res: ServerResponse) {
  const partes: Buffer[] = [];
  for await (const p of req) partes.push(p as Buffer);
  const cuerpo = Buffer.concat(partes);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
  }
  const respuesta = await manejarPeticion(
    new Request(`http://${req.headers.host ?? "localhost"}${req.url ?? "/"}`, {
      method: req.method,
      headers,
      body: ["GET", "HEAD"].includes(req.method ?? "GET") || cuerpo.length === 0 ? undefined : cuerpo,
    }),
  );
  res.writeHead(respuesta.status, Object.fromEntries(respuesta.headers));
  res.end(Buffer.from(await respuesta.arrayBuffer()));
}
