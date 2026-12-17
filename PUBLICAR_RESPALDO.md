# Tarea: publicar "Exportar / importar mis datos"

Instrucciones para Claude Code en la máquina de Jonathan. El código ya está en `origin/master`
(commit "Exportar e importar mis datos desde Ajustes"). Falta publicarlo y probarlo, porque eso
no se pudo hacer desde la nube (sin Vercel, sin Android SDK y sin Supabase local).

## Qué cambió

- `packages/core/src/respaldo.ts`: `exportarDatos`, `importarDatos`, `leerRespaldo`, `resumirRespaldo`.
- `apps/web/src/componentes/AjustesDatos.tsx`: sección "Tus datos" en Ajustes (botones Exportar e Importar).
- `apps/web/package.json`: plugins nuevos `@capacitor/filesystem` y `@capacitor/share` (en el APK el
  archivo se guarda en caché y se abre el menú de compartir).
- `packages/core/test/respaldo.test.ts`: pruebas con cliente simulado.
- No hay migraciones nuevas: no hay que tocar la base de datos.

## Pasos

1. `git pull origin master`
2. `pnpm install` (trae los dos plugins nuevos).
3. Revisar que todo compile y pase:
   - `pnpm --filter @prodo/core typecheck` y `pnpm --filter @prodo/web typecheck`
   - `pnpm test`
   - Si Docker está disponible: `pnpm db:start` y otra vez `pnpm test`, para que corra la integración.
4. `pnpm publicar` (APK + deploy de producción en Vercel). El script de APK corre `npx cap sync android`,
   que registra los plugins nuevos en el proyecto Android. Si falla por los plugins, correr
   `cd apps/web && npx cap sync android` y repetir.
5. Si `pnpm publicar` cambió archivos versionados, hacer commit y `git push origin master` (regla de CLAUDE.md).

## Prueba (pedirle a Jonathan que la haga, o hacerla con él)

En la web de producción:

1. Ajustes → Tus datos → Exportar mis datos. Debe bajar `prodo-respaldo-AAAA-MM-DD.json`.
2. Crear una tarea de prueba con un checklist, exportar otra vez y luego borrar esa tarea.
3. Importar datos → elegir el archivo. Debe pedir confirmación con el resumen
   ("X listas, Y tareas…") y luego decir "Importado".
4. La tarea de prueba vuelve con su checklist, y no aparece nada duplicado.

En el APK nuevo:

5. Exportar abre el menú de compartir de Android. Guardar en Drive o en Archivos.
6. Importar abre el selector de archivos y funciona igual que en la web.

Si algo falla, revisar en la consola el error de PostgREST. Lo más probable es una política RLS o
un trigger (`grupos_validar`, `tareas_validar_grupo`) que rechace alguna fila.

## Al terminar

- Marcar en `SEGUIMIENTO.md` las casillas pendientes de "Exportar e importar mis datos (2026-12-17)".
- Borrar este archivo (`PUBLICAR_RESPALDO.md`), hacer commit y push.
