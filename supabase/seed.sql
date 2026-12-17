-- Datos de ejemplo para desarrollo local (supabase db reset los carga).
-- Usuarios: ana@ejemplo.com y beto@ejemplo.com, ambos con contraseña "prodo1234".
-- En la base compartida no hay trigger en auth.users: los perfiles se crean aquí (la app los crea al entrar).
set search_path = prodo, public, extensions;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new)
values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated',
   'ana@ejemplo.com', crypt('prodo1234', gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ana Pérez"}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '22222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated',
   'beto@ejemplo.com', crypt('prodo1234', gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Beto Gómez"}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values
  (gen_random_uuid(), '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111',
   '{"sub":"11111111-1111-4111-8111-111111111111","email":"ana@ejemplo.com"}', 'email', now(), now(), now()),
  (gen_random_uuid(), '22222222-2222-4222-8222-222222222222', '22222222-2222-4222-8222-222222222222',
   '{"sub":"22222222-2222-4222-8222-222222222222","email":"beto@ejemplo.com"}', 'email', now(), now(), now());

insert into perfiles (id, correo, nombre) values
  ('11111111-1111-4111-8111-111111111111', 'ana@ejemplo.com', 'Ana Pérez'),
  ('22222222-2222-4222-8222-222222222222', 'beto@ejemplo.com', 'Beto Gómez');

-- Grupo UTP de Ana con la lista Tesis (compartida con Beto como editor) y su sección Pendientes
insert into grupos (id, dueno_id, padre_id, tipo, nombre, color, icono, posicion) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', null, 'espacio', 'UTP', 'azul', '🎓', 0),
  ('aaaaaaaa-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000001', 'lista', 'Tesis', 'morado', '📚', 0),
  ('aaaaaaaa-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000002', 'seccion', 'Pendientes', 'ninguno', null, 0);

insert into compartidos (grupo_id, usuario_id, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'editor');

insert into tareas (id, dueno_id, grupo_id, asignado_a, titulo, color, fecha_limite, posicion) values
  ('bbbbbbbb-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000003',
   '22222222-2222-4222-8222-222222222222', 'Entregar capítulo 1', 'naranja', now() + interval '3 days', 0),
  ('bbbbbbbb-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', null, null,
   'Comprar café', 'ninguno', null, 0);

insert into bloques (tarea_id, tipo, contenido, marcado, color, nivel, posicion) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'titulo',    'Antes de entregar', false, 'ninguno', 0, 0),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'texto',     'El profe pidió formato APA y máximo 20 páginas.', false, 'ninguno', 0, 1),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'checkbox',  'Revisar bibliografía', true, 'ninguno', 0, 2),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'checkbox',  'Corregir citas', false, 'amarillo', 1, 3),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'separador', '', false, 'ninguno', 0, 4),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'checkbox',  'Enviar al asesor', false, 'rojo', 0, 5);

insert into etiquetas (id, dueno_id, nombre, color) values
  ('cccccccc-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'urgente', 'rojo');
insert into tarea_etiquetas (tarea_id, etiqueta_id) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001');
