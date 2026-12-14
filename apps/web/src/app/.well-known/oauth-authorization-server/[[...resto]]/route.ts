// Metadatos OAuth para que Claude descubra cómo iniciar sesión (ver apps/mcp/src/nucleo.ts)
import { manejarPeticion } from "@prodo/mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = manejarPeticion;
export const OPTIONS = manejarPeticion;
