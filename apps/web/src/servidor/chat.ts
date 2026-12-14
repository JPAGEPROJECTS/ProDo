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
// Si el modelo principal está saturado (503) o al límite (429), se prueba el siguiente Flash gratuito
const MODELOS = [
  process.env.GEMINI_MODELO || "gemini-flash-latest",
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite",
].filter((m, i, l) => l.indexOf(m) === i);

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

function esSaturado(e: unknown) {
  const err = e as { status?: number; code?: number; message?: string };
  return (
    [500, 502, 503, 504].includes(err?.status ?? err?.code ?? 0) ||
    /50[0234]|UNAVAILABLE|DEADLINE_EXCEEDED|INTERNAL|overloaded|high demand|timeout|timed out|abort/i.test(err?.message ?? "") ||
    (e as Error)?.name === "AbortError"
  );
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
  // v1beta: los alias "-latest" de Gemini no existen en la API v1 (la que usa el SDK por defecto)
  // Sin reintentos internos y con tiempo máximo: si un modelo está saturado pasamos al siguiente
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1beta", timeout: 20_000, retryOptions: { attempts: 1 } },
  });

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
    let ultimoError: unknown = null;
    for (const modelo of MODELOS) {
      try {
        respuesta = await ai.models.generateContent({
          model: modelo,
          contents,
          config: {
            systemInstruction,
            tools: [{ functionDeclarations: functionDeclarationsGemini() }],
          },
        });
        break;
      } catch (e) {
        ultimoError = e;
        if (!esLimite(e) && !esSaturado(e)) throw e;
      }
    }
    if (!respuesta) {
      if (esLimite(ultimoError)) {
        throw new ErrorHttp(
          429,
          "Se alcanzó el límite gratuito de Gemini por ahora. Espera un minuto e inténtalo de nuevo 🙏",
        );
      }
      throw new ErrorHttp(503, "Gemini está muy ocupado en este momento. Inténtalo de nuevo en un rato 🙏");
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
