// Avatares de las personas (perfiles.avatar). Valor guardado:
//   null                     → iniciales sobre su color
//   "personaje:<id>"         → personaje dibujado de la app (componentes/AvatarArte.tsx)
//   "icono:<icono>:<color>"  → icono sobre un color de la paleta
//   URL https                → foto subida al bucket prodo-avatares (carpeta <usuario_id>/)
import { nuevoId } from "@prodo/core";
import { supabase } from "./supabase";

export const BUCKET_AVATARES = "prodo-avatares";

export const PERSONAJES = [
  { id: "zorro", nombre: "Zorro" },
  { id: "gato", nombre: "Gato" },
  { id: "oso", nombre: "Oso" },
  { id: "panda", nombre: "Panda" },
  { id: "buho", nombre: "Búho" },
  { id: "rana", nombre: "Rana" },
  { id: "pinguino", nombre: "Pingüino" },
  { id: "conejo", nombre: "Conejo" },
  { id: "koala", nombre: "Koala" },
  { id: "leon", nombre: "León" },
  { id: "mapache", nombre: "Mapache" },
  { id: "ballena", nombre: "Ballena" },
  { id: "pollito", nombre: "Pollito" },
  { id: "raton", nombre: "Ratón" },
  { id: "perro", nombre: "Perro" },
  { id: "tigre", nombre: "Tigre" },
] as const;
export type IdPersonaje = (typeof PERSONAJES)[number]["id"];

/** Iconos para el avatar (nombres de componentes/AvatarArte.tsx → ICONOS). */
export const ICONOS_AVATAR = [
  "estrella", "corazon", "hoja", "llama", "rayo", "cohete", "cafe", "musica",
  "camara", "libro", "bici", "paleta", "sol", "luna", "nube", "montana",
  "ancla", "fantasma", "mando", "codigo", "pesa", "avion", "flor", "huella",
] as const;
export type IconoAvatar = (typeof ICONOS_AVATAR)[number];

export const NOMBRE_ICONO: Record<IconoAvatar, string> = {
  estrella: "Estrella", corazon: "Corazón", hoja: "Hoja", llama: "Llama", rayo: "Rayo",
  cohete: "Cohete", cafe: "Café", musica: "Música", camara: "Cámara", libro: "Libro",
  bici: "Bicicleta", paleta: "Paleta", sol: "Sol", luna: "Luna", nube: "Nube",
  montana: "Montaña", ancla: "Ancla", fantasma: "Fantasma", mando: "Videojuegos",
  codigo: "Código", pesa: "Pesa", avion: "Avión", flor: "Flor", huella: "Huella",
};

/** Colores de la paleta de la app (tokens --c-* de globals.css). */
export const COLORES_AVATAR = [
  { id: "sky", nombre: "Cielo" },
  { id: "mint", nombre: "Menta" },
  { id: "amber", nombre: "Ámbar" },
  { id: "coral", nombre: "Coral" },
  { id: "pink", nombre: "Rosa" },
  { id: "violet", nombre: "Lavanda" },
  { id: "red", nombre: "Rojo" },
  { id: "gray", nombre: "Gris" },
] as const;
export type ColorAvatar = (typeof COLORES_AVATAR)[number]["id"];

export type AvatarLeido =
  | { tipo: "iniciales" }
  | { tipo: "personaje"; id: IdPersonaje }
  | { tipo: "icono"; icono: IconoAvatar; color: ColorAvatar }
  | { tipo: "foto"; url: string };

export function leerAvatar(valor: string | null | undefined): AvatarLeido {
  if (!valor) return { tipo: "iniciales" };
  if (valor.startsWith("personaje:")) {
    const id = valor.slice(10);
    if (PERSONAJES.some((p) => p.id === id)) return { tipo: "personaje", id: id as IdPersonaje };
  } else if (valor.startsWith("icono:")) {
    const [, icono, color] = valor.split(":");
    if (
      (ICONOS_AVATAR as readonly string[]).includes(icono) &&
      COLORES_AVATAR.some((c) => c.id === color)
    )
      return { tipo: "icono", icono: icono as IconoAvatar, color: color as ColorAvatar };
  } else if (/^https:\/\//.test(valor)) {
    return { tipo: "foto", url: valor };
  }
  return { tipo: "iniciales" };
}

export const valorPersonaje = (id: IdPersonaje) => `personaje:${id}`;
export const valorIcono = (icono: IconoAvatar, color: ColorAvatar) => `icono:${icono}:${color}`;

/** Recorta al centro en cuadrado y lo deja en 256 px JPEG (pesa unos 20 KB). */
async function recortar(archivo: File): Promise<Blob> {
  const img = await createImageBitmap(archivo);
  const lado = Math.min(img.width, img.height);
  const lienzo = document.createElement("canvas");
  lienzo.width = lienzo.height = 256;
  lienzo
    .getContext("2d")!
    .drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 256, 256);
  img.close();
  return new Promise((ok, mal) =>
    lienzo.toBlob((b) => (b ? ok(b) : mal(new Error("No pude procesar la imagen."))), "image/jpeg", 0.85),
  );
}

/** Sube la foto y devuelve su URL pública. */
export async function subirFotoAvatar(uid: string, archivo: File): Promise<string> {
  if (!archivo.type.startsWith("image/")) throw new Error("Elige un archivo de imagen.");
  const blob = await recortar(archivo);
  const ruta = `${uid}/${nuevoId()}.jpg`;
  const { error } = await supabase()
    .storage.from(BUCKET_AVATARES)
    .upload(ruta, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
  if (error) throw new Error(error.message);
  return supabase().storage.from(BUCKET_AVATARES).getPublicUrl(ruta).data.publicUrl;
}

/** Borra la foto anterior si era una subida por esta persona (no falla si no se puede). */
export async function borrarFotoAvatar(uid: string, valor: string | null | undefined) {
  const marca = `/${BUCKET_AVATARES}/${uid}/`;
  if (!valor || !valor.includes(marca)) return;
  const ruta = uid + "/" + valor.split(marca)[1].split("?")[0];
  await supabase().storage.from(BUCKET_AVATARES).remove([ruta]).catch(() => {});
}
