// Lógica del chat con Gemini (lado servidor). Ejecuta las acciones con el JWT del usuario, nunca con la service role.
import { GoogleGenAI, type Content, type Part } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import {
  ejecutarAccion,
  functionDeclarationsGemini,
  INSTRUCCIONES_IA,
  ESQUEMA,
  type Contexto,
  type Database,
} from "@prodo/core";

export const MAX_PASOS = 8;
const MODELO = process.env.GEMINI_MODELO || "gemini-flash-latest";

export interface MensajeChat {
  rol: "usuario" | "modelo";
  texto: string;
}

export class ErrorHttp extends Error {
  constructor(
    public estado: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

/** Crea un cliente de Supabase con el JWT del usuario y verifica que sea válido. */
export async function contextoDesdeToken(token: string | null): Promise<Contexto> {
  if (!token) throw new ErrorHttp(401, "Falta iniciar sesión.");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const supabase = createClient<Database, typeof ESQUEMA>(url, anon, {
    db: { schema: ESQUEMA },
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) throw new ErrorHttp(401, "La sesión venció. Vuelve a entrar.");
  return { supabase, usuarioId: data.user.id, origen: "ia" };
}

function esLimite(e: unknown) {
  const err = e as { status?: number; code?: number; message?: string };
  return (
    err?.status === 429 ||
    err?.code === 429 ||
    /429|RESOURCE_EXHAUSTED|quota/i.test(err?.message ?? "")
  );
}

export async function conversar(mensajes: MensajeChat[], ctx: Contexto, zonaHoraria: string) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new ErrorHttp(500, "El servidor no tiene configurada la API key de Gemini.");
  const ai = new GoogleGenAI({ apiKey });

  const ahora = new Date().toLocaleString("es", {
    timeZone: zonaHoraria,
    dateStyle: "full",
    timeStyle: "short",
  });
  const systemInstruction =
    `${INSTRUCCIONES_IA}\nAhora es ${ahora} (zona horaria ${zonaHoraria}). ` +
    "Cuando el usuario diga fechas relativas (mañana, el viernes), conviértelas a ISO 8601 con esa zona horaria.";

  const contents: Content[] = mensajes.slice(-20).map((m) => ({
    role: m.rol === "usuario" ? "user" : "model",
    parts: [{ text: m.texto }],
  }));
  const acciones: string[] = [];

  for (let paso = 0; paso < MAX_PASOS; paso++) {
    let respuesta;
    try {
      respuesta = await ai.models.generateContent({
        model: MODELO,
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: functionDeclarationsGemini() }],
        },
      });
    } catch (e) {
      if (esLimite(e)) {
        throw new ErrorHttp(
          429,
          "Se alcanzó el límite gratuito de Gemini por ahora. Espera un minuto e inténtalo de nuevo 🙏",
        );
      }
      throw e;
    }

    const llamadas = respuesta.functionCalls ?? [];
    if (llamadas.length === 0) {
      return { texto: respuesta.text ?? "(sin respuesta)", acciones };
    }

    contents.push(
      respuesta.candidates?.[0]?.content ?? {
        role: "model",
        parts: llamadas.map((fc) => ({ functionCall: fc })),
      },
    );
    const partes: Part[] = [];
    for (const llamada of llamadas) {
      const nombre = llamada.name ?? "";
      acciones.push(nombre);
      let resultado: unknown;
      try {
        resultado = { ok: true, datos: await ejecutarAccion(nombre, llamada.args ?? {}, ctx) };
      } catch (e) {
        resultado = { ok: false, error: (e as Error).message };
      }
      partes.push({
        functionResponse: {
          id: llamada.id,
          name: nombre,
          response: resultado as Record<string, unknown>,
        },
      });
    }
    contents.push({ role: "user", parts: partes });
  }
  return {
    texto: "Hice varios pasos y llegué al tope de 8 acciones seguidas. ¿Quieres que continúe?",
    acciones,
  };
}
