// Mismo servidor MCP en /mcp/<alias>: permite conectar en Claude otra cuenta de ProDo con otra URL.
import { manejarPeticion } from "@prodo/mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = manejarPeticion;
export const POST = manejarPeticion;
export const DELETE = manejarPeticion;
export const OPTIONS = manejarPeticion;
