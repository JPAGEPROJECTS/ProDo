"use client";
import { useState } from "react";
import { guardarConfig, leerConfig } from "@/lib/config";
import { reiniciarCliente } from "@/lib/supabase";

/** Se muestra en el APK si se compiló sin las variables de Supabase. */
export function ConfigServidor({ onListo }: { onListo?: () => void }) {
  const previa = leerConfig();
  const [url, setUrl] = useState(previa?.supabaseUrl ?? "");
  const [clave, setClave] = useState(previa?.supabaseAnonKey ?? "");
  const [api, setApi] = useState(previa?.apiUrl ?? "");
  return (
    <form
      className="mx-auto flex max-w-md flex-col gap-3 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        guardarConfig({
          supabaseUrl: url.trim(),
          supabaseAnonKey: clave.trim(),
          apiUrl: api.trim(),
        });
        reiniciarCliente();
        if (onListo) onListo();
        else location.reload();
      }}
    >
      <h1 className="text-2xl font-bold">Conectar con tu servidor</h1>
      <p className="text-sm text-zinc-500">
        Escribe los datos de tu proyecto de Supabase (Project Settings → API). Solo hace falta una
        vez.
      </p>
      <label className="text-sm font-medium">
        URL de Supabase
        <input
          className="campo mt-1"
          required
          placeholder="https://xxxx.supabase.co"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <label className="text-sm font-medium">
        Clave pública (anon / publishable)
        <input
          className="campo mt-1"
          required
          value={clave}
          onChange={(e) => setClave(e.target.value)}
        />
      </label>
      <label className="text-sm font-medium">
        URL de la app web (para el chat con Gemini)
        <input
          className="campo mt-1"
          placeholder="https://prodo.vercel.app"
          value={api}
          onChange={(e) => setApi(e.target.value)}
        />
      </label>
      <button className="boton-primario mt-2">Guardar</button>
    </form>
  );
}
