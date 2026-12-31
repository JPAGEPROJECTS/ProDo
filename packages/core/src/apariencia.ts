// Copia del tema y el acento en el perfil (perfiles.apariencia), para clientes externos como el widget.
// Los ids deben coincidir con TEMAS y ACENTOS de apps/web/src/lib (lo comprueba test/apariencia.test.ts).
import { z } from "zod";

export const IDS_TEMAS = [
  "claro",
  "papel",
  "sepia",
  "contraste-claro",
  "oscuro",
  "grafito",
  "bosque",
  "amoled",
  "contraste-oscuro",
] as const;

export const IDS_ACENTOS = [
  "lima",
  "menta",
  "cielo",
  "lavanda",
  "rosa",
  "coral",
  "ambar",
  "neutro",
] as const;

export const esquemaApariencia = z.strictObject({
  /** "sistema" se guarda tal cual: quien lo lee decide claro u oscuro según su equipo. */
  tema: z.enum([...IDS_TEMAS, "sistema"]),
  tema_claro: z.enum(IDS_TEMAS),
  tema_oscuro: z.enum(IDS_TEMAS),
  acento: z.enum(IDS_ACENTOS),
});

export type AparienciaPerfil = z.infer<typeof esquemaApariencia>;

export const APARIENCIA_POR_DEFECTO: Readonly<AparienciaPerfil> = {
  tema: "oscuro",
  tema_claro: "claro",
  tema_oscuro: "oscuro",
  acento: "lima",
};

/** Lo guardado en la base, campo a campo: lo que falte o no se reconozca queda por defecto. */
export function leerApariencia(valor: unknown): AparienciaPerfil {
  const v = (valor && typeof valor === "object" ? valor : {}) as Record<string, unknown>;
  const campo = <K extends keyof AparienciaPerfil>(k: K): AparienciaPerfil[K] => {
    const r = esquemaApariencia.shape[k].safeParse(v[k]);
    return (r.success ? r.data : APARIENCIA_POR_DEFECTO[k]) as AparienciaPerfil[K];
  };
  return {
    tema: campo("tema"),
    tema_claro: campo("tema_claro"),
    tema_oscuro: campo("tema_oscuro"),
    acento: campo("acento"),
  };
}
