import { z } from "zod";
import { contextoDesdeToken, conversar, ErrorHttp } from "@/servidor/chat";

export const runtime = "nodejs";
export const maxDuration = 60;

// El APK llama desde otro origen (https://localhost); la autenticación va en el header, no en cookies
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

const Entrada = z.object({
  mensajes: z
    .array(z.object({ rol: z.enum(["usuario", "modelo"]), texto: z.string().max(8000) }))
    .min(1)
    .max(50),
  zonaHoraria: z.string().max(64).optional(),
});

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(req: Request) {
  try {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
    const ctx = await contextoDesdeToken(token);
    const cuerpo = Entrada.safeParse(await req.json().catch(() => null));
    if (!cuerpo.success) throw new ErrorHttp(400, "Petición inválida.");
    const zona = cuerpo.data.zonaHoraria ?? "America/Panama";
    const r = await conversar(cuerpo.data.mensajes, ctx, zona);
    return Response.json(r, { headers: CORS });
  } catch (e) {
    const estado = e instanceof ErrorHttp ? e.estado : 500;
    const mensaje = e instanceof ErrorHttp ? e.message : "Algo falló al hablar con Gemini.";
    if (estado === 500) console.error(e);
    return Response.json({ error: mensaje }, { status: estado, headers: CORS });
  }
}
