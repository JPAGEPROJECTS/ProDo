-- Apariencia: copia del tema y el acento elegidos (perfiles.apariencia) para clientes externos, como el
-- widget de iPhone. La app sigue pintando desde su localStorage; gana el último cambio. Valor:
--   {"tema": "sistema", "tema_claro": "papel", "tema_oscuro": "bosque", "acento": "lima"}
-- Los ids no se enumeran aquí (un tema nuevo no necesita migración): solo forma y tamaño.
-- Lo ven todos los usuarios con sesión (la política "ver perfiles" ya lo permite).
alter table prodo.perfiles
  add column if not exists apariencia jsonb constraint perfiles_apariencia_forma check (
    case
      when apariencia is null then true
      when jsonb_typeof(apariencia) <> 'object' then false
      else
        apariencia - array['tema', 'tema_claro', 'tema_oscuro', 'acento'] = '{}'::jsonb
        and pg_column_size(apariencia) <= 300
        and not jsonb_path_exists(apariencia, 'strict $.* ? (@.type() != "string" || !(@ like_regex "^[a-z0-9-]{1,30}$"))')
    end
  );

comment on column prodo.perfiles.apariencia is
  'Tema y acento elegidos, para clientes externos (widget). null = todavía sin subir.';

notify pgrst, 'reload schema';
