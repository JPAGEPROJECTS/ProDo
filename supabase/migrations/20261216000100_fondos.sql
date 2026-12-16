-- Fondos: uno general por persona (perfiles.fondo) y, opcional, uno por grupo (grupos.fondo, lo ven
-- todos los que comparten el grupo). Valor: "incluido:<id>" (fondos que trae la app) o la URL pública
-- de una imagen subida al bucket prodo-fondos. null = sin fondo / usar el general.
alter table prodo.perfiles add column fondo text check (fondo is null or length(fondo) <= 500);
alter table prodo.grupos   add column fondo text check (fondo is null or length(fondo) <= 500);

-- Imágenes subidas: bucket público (para que el fondo de un grupo compartido lo vean todos y quede en
-- la caché del navegador). Cada persona sube, lista y borra solo en su carpeta: <usuario_id>/<archivo>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('prodo-fondos', 'prodo-fondos', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "prodo-fondos: subir en su carpeta" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'prodo-fondos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "prodo-fondos: ver su carpeta" on storage.objects
  for select to authenticated
  using (bucket_id = 'prodo-fondos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "prodo-fondos: borrar en su carpeta" on storage.objects
  for delete to authenticated
  using (bucket_id = 'prodo-fondos' and (storage.foldername(name))[1] = auth.uid()::text);
