"use client";
// Exportar e importar los datos propios (respaldo en JSON). Necesita conexión.
import { exportarDatos, importarDatos, leerRespaldo, resumirRespaldo, type ResumenRespaldo } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, FileDown, FileUp, LoaderCircle } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { esNativo } from "@/lib/plataforma";
import { supabase } from "@/lib/supabase";

function describir(r: ResumenRespaldo) {
  const partes = [
    [r.listas, "lista", "listas"],
    [r.tareas, "tarea", "tareas"],
    [r.etiquetas, "etiqueta", "etiquetas"],
    [r.plantillas, "plantilla", "plantillas"],
    [r.recordatorios, "recordatorio", "recordatorios"],
  ] as const;
  return partes
    .filter(([n]) => n > 0)
    .map(([n, uno, varios]) => `${n} ${n === 1 ? uno : varios}`)
    .join(", ") || "nada";
}

/** En la web descarga el archivo; en el APK lo guarda y abre el menú para compartirlo o guardarlo. */
async function guardarArchivo(nombre: string, contenido: string) {
  if (esNativo()) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
      import("@capacitor/filesystem"),
      import("@capacitor/share"),
    ]);
    const { uri } = await Filesystem.writeFile({
      path: nombre,
      data: contenido,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({ title: "Respaldo de ProDo", files: [uri] });
    return;
  }
  const url = URL.createObjectURL(new Blob([contenido], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AjustesDatos({
  uid,
  Seccion,
  Fila,
}: {
  uid: string;
  Seccion: (p: { titulo?: string; children: ReactNode }) => ReactNode;
  Fila: (p: { icono: ReactNode; texto: string; children?: ReactNode; onClick?: () => void }) => ReactNode;
}) {
  const qc = useQueryClient();
  const entrada = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState<"exportar" | "importar" | null>(null);
  const [estado, setEstado] = useState<{ texto: string; error?: boolean } | null>(null);

  function sinRed() {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setEstado({ texto: "Necesitas conexión a internet para esto.", error: true });
      return true;
    }
    return false;
  }

  async function exportar() {
    if (ocupado || sinRed()) return;
    setOcupado("exportar");
    setEstado(null);
    try {
      const respaldo = await exportarDatos(supabase(), uid);
      const dia = new Date().toISOString().slice(0, 10);
      await guardarArchivo(`prodo-respaldo-${dia}.json`, JSON.stringify(respaldo, null, 2));
      setEstado({ texto: `Exportado: ${describir(resumirRespaldo(respaldo))}.` });
    } catch (e) {
      const m = (e as Error).message;
      // Cerrar el menú de compartir sin elegir nada no es un error
      if (!/cancel/i.test(m)) setEstado({ texto: "No se pudo exportar: " + m, error: true });
    } finally {
      setOcupado(null);
    }
  }

  async function importar(archivo: File) {
    if (sinRed()) return;
    setEstado(null);
    try {
      const respaldo = leerRespaldo(await archivo.text());
      const mismaCuenta = respaldo.usuario_id === uid;
      const aviso = mismaCuenta
        ? "Lo que ya tienes no se cambia; solo se crea lo que falte."
        : "Este respaldo es de otra cuenta: todo se creará como tuyo.";
      if (!confirm(`¿Importar ${describir(resumirRespaldo(respaldo))}?\n\n${aviso}`)) return;
      setOcupado("importar");
      const resumen = await importarDatos(supabase(), uid, respaldo);
      await qc.invalidateQueries();
      setEstado({ texto: `Importado: ${describir(resumen)}.` });
    } catch (e) {
      setEstado({ texto: "No se pudo importar: " + (e as Error).message, error: true });
    } finally {
      setOcupado(null);
    }
  }

  const indicador = (cual: "exportar" | "importar") =>
    ocupado === cual ? (
      <LoaderCircle size={16} strokeWidth={2} className="animate-spin text-muted" />
    ) : (
      <ChevronRight size={16} strokeWidth={2} className="text-muted" />
    );

  return (
    <>
      <Seccion titulo="Tus datos">
        <Fila icono={<FileDown size={16} strokeWidth={2} />} texto="Exportar mis datos" onClick={exportar}>
          {indicador("exportar")}
        </Fila>
        <Fila
          icono={<FileUp size={16} strokeWidth={2} />}
          texto="Importar datos"
          onClick={() => !ocupado && entrada.current?.click()}
        >
          {indicador("importar")}
        </Fila>
        <input
          ref={entrada}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const archivo = e.target.files?.[0];
            e.target.value = "";
            if (archivo) importar(archivo);
          }}
        />
      </Seccion>
      <p
        className={`-mt-2 mb-4 px-5 text-sm ${estado?.error ? "text-danger" : "text-text-2"}`}
        role={estado?.error ? "alert" : "status"}
      >
        {estado?.texto ??
          "Un archivo con tus listas, tareas, etiquetas, plantillas y recordatorios. No incluye lo que otros te compartieron."}
      </p>
    </>
  );
}
