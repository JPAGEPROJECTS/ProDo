"use client";
// Cuentas vinculadas: llamadas a las RPC de la base (migración 20261228000000_cuentas_vinculadas).
// Son escrituras con la sesión del usuario y sin cola sin conexión: un vínculo no se aplica "más tarde".
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { supabase } from "./supabase";

export interface Vinculo {
  vinculo_id: string;
  /** "accedo" = puedo actuar en esa cuenta; "me_acceden" = esa persona puede actuar en la mía. */
  direccion: "accedo" | "me_acceden";
  cuenta_id: string;
  nombre: string | null;
  correo: string | null;
  usuario: string | null;
  avatar: string | null;
  alias: string | null;
  creado_en: string;
}

export interface Actividad {
  en: string;
  actor_nombre: string | null;
  herramienta: string;
}

export interface SolicitanteCodigo {
  nombre: string | null;
  correo: string | null;
  usuario: string | null;
}

export const LARGO_ALIAS = 30;
export const LARGO_CODIGO = 12;

/** Solo letras y números, en mayúsculas (lo demás lo ignora también la base). */
export const limpiarCodigo = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, LARGO_CODIGO);
/** En bloques de 4 para leerlo y dictarlo: ABCD-EFGH-JKLM. */
export const agruparCodigo = (c: string) => c.match(/.{1,4}/g)?.join("-") ?? "";

type ErrorRpc = { message: string; code?: string };
// tipos-db puede no traer todavía estas funciones: se tipan aquí
type ClienteRpc = {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: ErrorRpc | null }>;
};

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await (supabase() as unknown as ClienteRpc).rpc(fn, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

/** Las funciones que devuelven una tabla llegan como arreglo. */
function primera<T>(data: T | T[] | null): T | null {
  return Array.isArray(data) ? (data[0] ?? null) : data;
}

/** ¿El servidor todavía no tiene la migración? */
export function faltaMigracion(e: unknown) {
  const { code, message } = e as ErrorRpc;
  return code === "PGRST202" || code === "42883" || /could not find the function/i.test(message ?? "");
}

export function mensajeError(e: unknown) {
  if (faltaMigracion(e)) return "Las cuentas vinculadas todavía no están disponibles en este servidor.";
  const mensaje = (e as Error).message;
  if (!navigator.onLine || /failed to fetch|networkerror|load failed/i.test(mensaje))
    return "Necesitas conexión para usar las cuentas vinculadas.";
  return mensaje;
}

export async function crearCodigo() {
  const fila = primera(await rpc<{ codigo: string; vence_en: string }[]>("crear_codigo_vinculo"));
  if (!fila) throw new Error("No se pudo generar el código. Inténtalo de nuevo.");
  return fila;
}

export async function verCodigo(codigo: string) {
  const fila = primera(await rpc<SolicitanteCodigo[]>("ver_codigo_vinculo", { p_codigo: codigo }));
  if (!fila) throw new Error(CODIGO_INVALIDO);
  return fila;
}

// La base no lanza error con un código malo (así cuenta el intento): devuelve vacío o null
const CODIGO_INVALIDO = "Ese código no existe, ya se usó o venció.";

export async function aceptarCodigo(codigo: string) {
  const vinculo = await rpc<string | null>("aceptar_codigo_vinculo", { p_codigo: codigo });
  if (!vinculo) throw new Error(CODIGO_INVALIDO);
  return vinculo;
}
export const desvincular = (vinculo: string) => rpc<void>("desvincular_cuenta", { p_vinculo: vinculo });
export const ponerAlias = (alias: string) => rpc<void>("poner_alias", { p_alias: alias });
export const renombrarCuenta = (vinculo: string, alias: string | null) =>
  rpc<void>("renombrar_cuenta", { p_vinculo: vinculo, p_alias: alias });

const CLAVE = ["cuentas-vinculadas"] as const;
// La otra persona puede cambiar esto en cualquier momento: la caché guardada no se da por fresca
const OPCIONES = { retry: false, refetchOnMount: "always" } as const;

export function useMiAlias() {
  return useQuery({
    queryKey: [...CLAVE, "alias"],
    queryFn: () => rpc<string | null>("mi_alias"),
    ...OPCIONES,
  });
}

/** `cada`: refresco periódico mientras hay un código esperando a que lo acepten. */
export function useVinculos(cada: number | false = false) {
  return useQuery({
    queryKey: [...CLAVE, "vinculos"],
    queryFn: async () => (await rpc<Vinculo[] | null>("mis_vinculos")) ?? [],
    ...OPCIONES,
    refetchInterval: cada,
  });
}

export function useActividad() {
  return useQuery({
    queryKey: [...CLAVE, "actividad"],
    queryFn: async () =>
      (await rpc<Actividad[] | null>("actividad_en_mi_cuenta", { p_limite: 50 })) ?? [],
    ...OPCIONES,
  });
}

export function useRefrescarCuentas() {
  const qc = useQueryClient();
  return useCallback(() => qc.invalidateQueries({ queryKey: CLAVE }), [qc]);
}
