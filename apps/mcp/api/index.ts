// Función de Vercel: todas las rutas se reescriben aquí (ver vercel.json)
import type { IncomingMessage, ServerResponse } from "node:http";
import { manejar } from "../src/servidor";

export const config = { maxDuration: 60 };

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    await manejar(req, res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500).end("Error interno");
  }
}
