// Fondos: los incluidos (public/fondos/<id>.svg) y las imágenes que sube cada persona al bucket
// prodo-fondos (carpeta <usuario_id>/). El valor guardado es "incluido:<id>" o la URL pública.
import { FONDOS_INCLUIDOS, nuevoId } from "@prodo/core";
import { supabase } from "./supabase";

export const BUCKET_FONDOS = "prodo-fondos";
const PREFIJO = "incluido:";

/** Valor guardado → URL de la imagen (o null). */
export function urlFondo(valor: string | null | undefined): string | null {
  if (!valor) return null;
  if (valor.startsWith(PREFIJO)) {
    const id = valor.slice(PREFIJO.length);
    return FONDOS_INCLUIDOS.some((f) => f.id === id) ? `/fondos/${id}.svg` : null;
  }
  return /^https?:\/\//.test(valor) ? valor : null;
}

export const valorIncluido = (id: string) => PREFIJO + id;

export interface FondoSubido {
  ruta: string;
  url: string;
}

/** Imágenes que subió la persona (más nuevas primero). */
export async function listarMisFondos(uid: string): Promise<FondoSubido[]> {
  const { data, error } = await supabase()
    .storage.from(BUCKET_FONDOS)
    .list(uid, { limit: 50, sortBy: { column: "created_at", order: "desc" } });
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((o) => o.id) // las carpetas vienen sin id
    .map((o) => {
      const ruta = `${uid}/${o.name}`;
      return { ruta, url: supabase().storage.from(BUCKET_FONDOS).getPublicUrl(ruta).data.publicUrl };
    });
}

/** Reduce la imagen a 1920 px de lado como máximo y la pasa a JPEG para que pese poco. */
async function comprimir(archivo: File): Promise<Blob> {
  const imagen = await createImageBitmap(archivo);
  const escala = Math.min(1, 1920 / Math.max(imagen.width, imagen.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(imagen.width * escala);
  lienzo.height = Math.round(imagen.height * escala);
  lienzo.getContext("2d")!.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
  imagen.close();
  return new Promise((ok, mal) =>
    lienzo.toBlob((b) => (b ? ok(b) : mal(new Error("No pude procesar la imagen."))), "image/jpeg", 0.82),
  );
}

/** Sube una imagen y devuelve su URL pública. */
export async function subirFondo(uid: string, archivo: File): Promise<string> {
  if (!archivo.type.startsWith("image/")) throw new Error("Elige un archivo de imagen.");
  const blob = await comprimir(archivo);
  const ruta = `${uid}/${nuevoId()}.jpg`;
  const { error } = await supabase()
    .storage.from(BUCKET_FONDOS)
    .upload(ruta, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
  if (error) throw new Error(error.message);
  return supabase().storage.from(BUCKET_FONDOS).getPublicUrl(ruta).data.publicUrl;
}

export async function borrarFondo(ruta: string) {
  const { error } = await supabase().storage.from(BUCKET_FONDOS).remove([ruta]);
  if (error) throw new Error(error.message);
}
