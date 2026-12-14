// Servidor local para desarrollo: pnpm --filter @prodo/mcp dev
import { createServer } from "node:http";
import { manejar } from "./servidor";

const puerto = Number(process.env.PORT ?? 3001);
createServer((req, res) => {
  manejar(req, res).catch((e) => {
    console.error(e);
    if (!res.headersSent) res.writeHead(500).end("Error interno");
  });
}).listen(puerto, () => console.log(`MCP de ProDo en http://localhost:${puerto}/mcp`));
