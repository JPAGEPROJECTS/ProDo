-- Avatares: cada persona elige cómo se la ve en ProDo (perfiles.avatar). Valor:
--   null                      → iniciales sobre su color (lo de siempre)
--   "personaje:<id>"          → uno de los personajes que trae la app
--   "icono:<icono>:<color>"   → un icono sobre un color de la paleta
--   URL https                 → foto subida al bucket prodo-avatares
-- Lo ven todos los usuarios con sesión (la política "ver perfiles" ya lo permite).
alter table prodo.perfiles
  add column if not exists avatar text check (avatar is null or length(avatar) <= 500);

-- Fotos: bucket público (los avatares se ven en tareas compartidas y quedan en la caché del
-- navegador). Cada persona sube, lista y borra solo en su carpeta: <usuario_id>/<archivo>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('prodo-avatares', 'prodo-avatares', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "prodo-avatares: subir en su carpeta" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'prodo-avatares' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "prodo-avatares: ver su carpeta" on storage.objects
  for select to authenticated
  using (bucket_id = 'prodo-avatares' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "prodo-avatares: borrar en su carpeta" on storage.objects
  for delete to authenticated
  using (bucket_id = 'prodo-avatares' and (storage.foldername(name))[1] = auth.uid()::text);
