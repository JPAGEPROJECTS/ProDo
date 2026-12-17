-- Pruebas de seguridad (RLS) con pgTAP. Se corren con: pnpm db:test  (supabase test db)
-- Usa los datos de seed.sql: Ana es dueña del proyecto "Tesis" y se lo compartió a Beto como editor.
begin;
set search_path = prodo, public, extensions;
select plan(21);

-- Usuarios extra para las pruebas
insert into auth.users (id, email, aud, role) values
  ('33333333-3333-4333-8333-333333333333', 'carla@ejemplo.com', 'authenticated', 'authenticated'),
  ('44444444-4444-4444-8444-444444444444', 'dani@ejemplo.com',  'authenticated', 'authenticated');
insert into perfiles (id, correo) values
  ('33333333-3333-4333-8333-333333333333', 'carla@ejemplo.com'),
  ('44444444-4444-4444-8444-444444444444', 'dani@ejemplo.com');

-- Ana comparte la lista "Pendientes" con Carla como LECTORA
insert into compartidos (grupo_id, usuario_id, rol)
values ('aaaaaaaa-0000-4000-8000-000000000003', '33333333-3333-4333-8333-333333333333', 'lector');

create or replace function pg_temp.como(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end $$;

-- ---------- 1) Un lector no puede editar ----------
select pg_temp.como('33333333-3333-4333-8333-333333333333');
select is((select count(*)::int from tareas where id = 'bbbbbbbb-0000-4000-8000-000000000001'), 1,
  'la lectora ve la tarea de la lista compartida');
select is((select count(*)::int from bloques where tarea_id = 'bbbbbbbb-0000-4000-8000-000000000001'), 6,
  'la lectora ve los bloques');
update tareas set titulo = 'hackeado' where id = 'bbbbbbbb-0000-4000-8000-000000000001';
update bloques set contenido = 'hackeado' where tarea_id = 'bbbbbbbb-0000-4000-8000-000000000001';
reset role;
select is((select titulo from tareas where id = 'bbbbbbbb-0000-4000-8000-000000000001'), 'Entregar capítulo 1',
  'la lectora no pudo cambiar el título');
select is((select count(*)::int from bloques where contenido = 'hackeado'), 0,
  'la lectora no pudo cambiar los bloques');
select pg_temp.como('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$insert into bloques (tarea_id, tipo, contenido, posicion) values ('bbbbbbbb-0000-4000-8000-000000000001', 'texto', 'x', 99)$$,
  '42501', null, 'la lectora no puede agregar bloques');
select throws_ok(
  $$insert into tareas (dueno_id, grupo_id, titulo) values ('33333333-3333-4333-8333-333333333333', 'aaaaaaaa-0000-4000-8000-000000000003', 'x')$$,
  '42501', null, 'la lectora no puede crear tareas en la lista');

-- ---------- 2) Un editor sí edita, pero no puede compartir ----------
select pg_temp.como('22222222-2222-4222-8222-222222222222');
select lives_ok(
  $$update bloques set marcado = true where tarea_id = 'bbbbbbbb-0000-4000-8000-000000000001' and contenido = 'Corregir citas'$$,
  'el editor puede marcar un checkbox');
select throws_ok(
  $$insert into compartidos (grupo_id, usuario_id, rol) values ('aaaaaaaa-0000-4000-8000-000000000002', '44444444-4444-4444-8444-444444444444', 'editor')$$,
  '42501', null, 'el editor no puede compartir el proyecto');
select throws_ok(
  $$insert into compartidos (tarea_id, usuario_id, rol) values ('bbbbbbbb-0000-4000-8000-000000000001', '44444444-4444-4444-8444-444444444444', 'lector')$$,
  '42501', null, 'el editor no puede compartir una tarea ajena');
delete from compartidos where usuario_id = '33333333-3333-4333-8333-333333333333';
reset role;
select is((select count(*)::int from compartidos where usuario_id = '33333333-3333-4333-8333-333333333333'), 1,
  'el editor no puede quitar accesos');

-- ---------- 3) Alguien sin acceso no ve nada ----------
select pg_temp.como('44444444-4444-4444-8444-444444444444');
select is((select count(*)::int from grupos), 0, 'sin acceso: no ve grupos');
select is((select count(*)::int from tareas), 0, 'sin acceso: no ve tareas');
select is((select count(*)::int from bloques), 0, 'sin acceso: no ve bloques');
select is((select count(*)::int from notificaciones), 0, 'sin acceso: no ve notificaciones ajenas');

-- ---------- 4) No se puede asignar a alguien sin acceso ----------
select pg_temp.como('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$update tareas set asignado_a = '44444444-4444-4444-8444-444444444444' where id = 'bbbbbbbb-0000-4000-8000-000000000001'$$,
  'P0001', 'Esa persona no tiene acceso a esta tarea', 'no se puede asignar a alguien sin acceso');

-- ---------- 5) No se pueden crear ciclos en los grupos ----------
-- UTP > Tesis > Pendientes: mover UTP dentro de Pendientes sería un ciclo
select throws_ok(
  $$update grupos set padre_id = 'aaaaaaaa-0000-4000-8000-000000000003' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  'P0001', 'Un grupo no puede quedar dentro de sí mismo', 'no se pueden crear ciclos en los grupos');

-- ---------- 6) Listas y grupos (como Microsoft To Do) ----------
select throws_ok(
  $$insert into grupos (dueno_id, padre_id, tipo, nombre) values
    ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000002', 'lista', 'x')$$,
  'P0001', 'Una lista solo puede ir dentro de un grupo', 'una lista no va dentro de otra lista');
select throws_ok(
  $$insert into grupos (dueno_id, padre_id, tipo, nombre) values
    ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000001', 'espacio', 'x')$$,
  'P0001', 'Un grupo no puede ir dentro de otro grupo ni de una lista', 'un grupo va siempre en la raíz');
select throws_ok(
  $$update tareas set grupo_id = 'aaaaaaaa-0000-4000-8000-000000000001' where id = 'bbbbbbbb-0000-4000-8000-000000000002'$$,
  'P0001', 'Las tareas van en una lista, no en un grupo', 'una tarea no va directo en un grupo');
select throws_ok(
  $$insert into grupos (dueno_id, padre_id, tipo, nombre) values
    ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000001', 'seccion', 'x')$$,
  'P0001', 'Una sección solo puede ir dentro de una lista', 'una sección va dentro de una lista');
select lives_ok(
  $$insert into grupos (dueno_id, padre_id, tipo, nombre) values
    ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000001', 'proyecto', 'Vieja')$$,
  'un cliente viejo que crea un proyecto dentro de un grupo crea una lista');

reset role;
select * from finish();
rollback;
