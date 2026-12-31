-- Reversa de 20261231000000_apariencia.sql (pegar en el SQL Editor). Se pierde solo la copia del tema y el
-- acento; cada equipo conserva los suyos. La web y el MCP siguen funcionando sin la columna.
alter table prodo.perfiles drop column if exists apariencia;
notify pgrst, 'reload schema';
