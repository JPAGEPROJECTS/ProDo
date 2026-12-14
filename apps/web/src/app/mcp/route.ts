// Servidor MCP para Claude (Streamable HTTP + OAuth de Supabase). La lógica está en apps/mcp.
import { manejarPeticion } from "@prodo/mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = manejarPeticion;
export const POST = manejarPeticion;
export const DELETE = manejarPeticion;
export const OPTIONS = manejarPeticion;
