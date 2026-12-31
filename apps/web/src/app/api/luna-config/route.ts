// Configuración pública de Supabase para la web estática de Luna (public/luna).
// La clave anon es pública por diseño; la seguridad está en RLS. No entra en el export del APK.
export function GET() {
  return Response.json(
    {
      url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
      key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
      vapid: process.env.NEXT_PUBLIC_VAPID_PUBLIC ?? "",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
