# Seguimiento de ProDo

Pendientes y estado de tareas abiertas. Lo más reciente arriba.

## Pendiente

### Oscuro de noche (2027-01-02)

- [x] Ajuste en Ajustes → Apariencia, apagado por defecto; web, APK y widgets. Sin cambios en la base.
- [ ] Publicar (`pnpm publicar`).
- [ ] Probar en el teléfono: widgets al empezar y terminar la franja.

### Todo en una sola nota (2026-12-28, reemplaza "nota arriba, casillas abajo")

- [x] Un solo documento: texto, casillas, separadores, títulos y listas mezclados; asa para arrastrar casillas (tocarla abre color y borrar).
- [x] Probado contra la base local a 390×844 (con ratón): escribir, pegar, deshacer, negrita entre renglones, arrastrar, color, recargar.
- [ ] Probar en el teléfono: arrastrar con el dedo y el teclado de Android.

### Nota y casillas, deshacer y modo Ordenar (2026-12-28)

- [x] Error al dar Enter en casillas: los cambios se guardan uno tras otro.
- [x] Tarea = nota con formato (negrita, cursiva, subrayado, tachado, resaltado, título, viñetas, numeración) + casillas. Pasar de una a otra.
- [x] Pegar varios renglones en una casilla crea una casilla por renglón.
- [x] Deshacer y rehacer (botones y Ctrl+Z) para texto y casillas.
- [x] Menú lateral: listas y grupos solo se mueven en modo "Ordenar".
- [x] Probado contra la base local a 390×844; sin cambios en la base de datos.
- [ ] Probar en el teléfono: seleccionar texto y aplicar formato con el teclado de Android, y arrastrar en modo Ordenar.
- [ ] Revisar en el reloj y en el widget que la nota se ve sin símbolos.
- [ ] Si dos personas editan la misma nota a la vez, gana el último que guarda.

### Entrar con nombre de usuario o correo (2026-12-23)

- [x] Web, APK y reloj aceptan correo o @usuario. La función `prodo.correo_para_entrar` entrega el correo solo con la contraseña correcta; 10 fallos cada 15 min por usuario.
- [x] Migración `20261223000000_entrar_con_usuario.sql` aplicada en producción el 2026-12-23; probada antes con PGlite. Publicado (APK + web).
- [x] Al crear la cuenta, el nombre queda como @usuario si es válido y está libre.
- [ ] Probar el login con usuario en la web, el teléfono y el reloj.
- [ ] Los usuarios viejos sin @usuario deben ponerlo en Ajustes → editar perfil (al 2026-12-23 solo 1 de 3 lo tiene).
- [ ] El repo sigue público: hacerlo privado en GitHub.

### Avatares de usuario (2026-12-22)

- [x] Columna `perfiles.avatar` y bucket público `prodo-avatares` (1 MB, cada quien en su carpeta): migración `20261222000000_avatares.sql`, probada en producción dentro de una transacción revertida.
- [x] Valores: `personaje:<id>` (16 personajes propios en SVG, `componentes/AvatarArte.tsx`), `icono:<icono>:<color>` (24 iconos Lucide × 8 colores de la paleta), URL de foto (recortada a 256 px JPEG) o null = iniciales. Lógica en `lib/avatares.ts`.
- [x] Ajustes → tocar el avatar del perfil abre `SelectorAvatar` (Personajes / Iconos / Foto, "Usar iniciales"). Personaje e icono se guardan también sin conexión; la foto necesita red. Al cambiar, se borra la foto anterior del bucket.
- [x] `AvatarPersona` busca el avatar en el mapa de compartidos (`useAvatarDe`), así sale en filas, tablero, diálogo de compartir y franja del editor sin tocar cada uso. También en la barra lateral.
- [x] El código tolera la base sin la columna (error 42703 → sin avatar).
- [x] Migración aplicada en producción el 2026-12-22 (Management API) y caché de PostgREST recargada: columna, bucket y 3 políticas verificados.
- [x] Publicado (APK + web) y subido a GitHub el 2026-12-22.
- [ ] Revisar en el celular (390×844) el selector de avatar y cómo se ve en tareas compartidas.
- [ ] Regenerar `tipos-db.ts` con `pnpm db:tipos` (se agregó `avatar` a mano).

### Mejoras del 2026-12-22 (sin conexión, temas, atajos, enfoque, estadísticas)

- [x] **Sin conexión / PWA**: `sw.js` v3 (abre sin red desde la primera visita, `offline.html`, fondos e imágenes de Storage en caché), píldora `EstadoConexion` en la cabecera, Ajustes → "Sin conexión" (pendientes, con error, reintentar/descartar, descargar todo, espacio usado), cola con errores permanentes en `prodo-pendientes-error`, aviso "Nueva versión disponible" en la web, manifest con shortcuts y `share_target` (`EntradasExternas.tsx`).
- [x] **Apariencia** (Ajustes → Apariencia, `lib/apariencia.ts`): 9 temas con `data-tema` (Claro, Papel, Sepia, Alto contraste claro, Oscuro, Grafito, Bosque, Negro puro, Alto contraste oscuro), tema de día/noche para "Sistema", tamaño de texto, densidad, reducir movimiento y 3 fuentes. Script inline sin parpadeo en `layout.tsx`.
- [x] **Paleta de comandos** (Ctrl/Cmd+K o botón Buscar) y atajos (`lib/atajos.ts`, "?" muestra la ayuda). Fechas en lenguaje natural (`lib/lenguajeNatural.ts`) en la hoja Nueva tarea, el campo rápido de la lista y la paleta.
- [x] **Modo enfoque** (Pomodoro, botón temporizador en el editor) y vista **Estadísticas** (`?vista=estadisticas`) con meta diaria visible en Hoy. Todo en el equipo, sin migraciones.
- [x] typecheck, lint (0 errores) y `next build` OK; login, temas y `offline.html` revisados a 390×844 con Playwright; la app abre sin red desde la caché del SW.
- [ ] Revisar con sesión iniciada a 390×844: cabecera del editor (7 botones), miniaturas de temas, paleta en móvil, modo enfoque, Estadísticas.
- [ ] Probar en el APK: barras del sistema con cada tema, alarma nativa del fin de fase del enfoque.
- [ ] Prioridad (`!alta`) necesita una columna nueva en `tareas` (migración).
- [ ] Selección múltiple de tareas en las listas.
- [ ] Precache de todos los chunks (hoy solo los que referencia `/`; el resto al usarse o con "Descargar todo").

### Mejoras de tareas compartidas (2026-12-21)

- [x] **Avatares**: en cada fila, si te la compartieron sale el avatar de la otra persona con un icono de compartir encima; si la compartiste tú, los avatares encimados (hasta 3 y "+N"). Dentro de una lista compartida se muestra una sola vez en la cabecera, y en las filas solo lo compartido por separado. También en el tablero. Componentes `AvatarPersona` / `PilaAvatares` (`ui.tsx`); color fijo por persona.
- [x] **Una sola consulta** `mapaCompartidos()` (compartidos visibles por RLS + perfiles), clave `["compartidos-mapa"]`, precargada y refrescada por Realtime. Lógica pura en `apps/web/src/lib/compartidas.ts`.
- [x] **Editor**: franja `BarraCompartida` ("Te la compartió X · puedes editar" / "Compartida con N personas", que abre el diálogo de compartir) y "Completada por X · hace 5 min".
- [x] **Diálogo de compartir**: avatares, fila "Tú · Dueño", permiso por persona, estado vacío útil y explicación de editor/lector.
- [x] **Vista "Compartidas"** en la barra lateral: lo que me compartieron y lo que compartí, con las completadas.
- [x] **Migración `20261221000000_completada_por.sql`** (aplicada en producción el 2026-12-21, probada antes en una transacción revertida): `tareas.completada_por` y `completada_en` por trigger; notificación nueva `completada` ("X completó …") para el resto con acceso, si tienen `notif_compartidos`; las tareas que se repiten copian sus compartidos directos a la siguiente sin volver a avisar.
- [x] "Asignada a X" con el nombre en tareas compartidas.
- [ ] Revisar en el celular (390×844) con dos cuentas: avatares, franja del editor, vista Compartidas y la notificación de completada.
- [ ] Regenerar `tipos-db.ts` con `pnpm db:tipos` (se agregaron a mano `completada_por` y `completada_en`).

### Tareas compartidas completadas (2026-12-21)

- [x] Si el dueño completa una tarea compartida, a quien se la compartieron le desaparecía: solo la veía en "Todas las pendientes", Hoy o Próximas (que ocultan las completadas), y "Sin lista" filtraba solo las propias. El estado ya era uno solo en la base (`tareas.completada`).
- [x] "Sin lista" ahora incluye las tareas compartidas directamente conmigo que no están en una lista que yo vea (`tareasCompartidasConmigo` en `packages/core/src/consultas.ts`), así que aparecen tachadas en "Completadas". Chip "Compartida" en la fila.
- [ ] Revisar en el celular (390×844) con dos cuentas: compartir una tarea, completarla desde el dueño y ver que al otro le sale completada en "Sin lista".

### Mejoras pedidas el 2026-12-19

- [x] **Barra azul en tablets (APK)**: venía del `colorPrimary` por defecto de Capacitor (#3F51B5). Colores propios en `res/values(-night)/colors.xml`, barras del sistema con el fondo de la app y plugin `ProdoSistema` que las pinta según el tema elegido (`lib/tema.ts`).
- [x] **Color de la app**: Ajustes → General → "Color de la app": lima, menta, cielo, lavanda, rosa, coral, ámbar o neutro. Cada uno con valores para claro y oscuro en `globals.css` (`[data-acento]`); se guarda en el equipo como el tema. Los widgets de Android siguen en lima.
- [ ] Revisar en la tablet que ya no salga la barra azul.
- [x] **Recordatorios como Samsung Reminder**: "Nuevo recordatorio" abre una hoja con Fecha, Hora, Alerta temprana (aviso extra antes), Repetir y Pantalla completa, con Cancelar | Guardar. "Repetir" tiene su pantalla: No repetir, cada N minutos (desde 1), horas, días, semanas, meses o años, lunes a viernes, y **Duración**: siempre, número de veces o hasta una fecha. Tocar un recordatorio lo edita. Migración `20261219000100_recordatorios_duracion.sql` (columnas `repetir_veces`, `repetir_hasta`, `sonado`), aplicada en producción y probada en una transacción revertida.
- [x] **Añadir al calendario**: botón con icono de calendario en la cabecera del editor de tareas. Abre Google Calendar o genera un `.ics` (Apple, Outlook, Samsung…; en el APK abre Compartir). El evento dura 30 min y termina a la hora límite; sin fecha, hoy todo el día (`lib/calendario.ts`, `BotonCalendario.tsx`).
- [x] **Recomendaciones**: Ajustes → Recomendaciones. Cualquiera escribe ideas para la app, todos las ven y cada uno borra las suyas (tabla `prodo.recomendaciones`).
- [x] **Más contraste en las casillas**: borde de 2 px con los tokens `--casilla-borde` / `--casilla-fondo`.
- [x] **Fondo menos opaco**: el velo sobre la imagen de fondo pasó de 74 % → 46 % a 52 % → 22 %.
- [x] **Cambiar el orden de las tareas**: manija para arrastrar en cada fila (en listas, Sin lista y Hoy). En Hoy el orden se guarda en el equipo y se reinicia cada día, porque Hoy mezcla tareas de varias listas.
- [x] **`#lista` al escribir una tarea**: sugiere las listas que coinciden (flechas, Enter o toque) y, si no existe, ofrece "Crear lista". Escribir `Llamar #SIGMA` y Enter también busca la lista o la crea.
- [x] **Recordatorios**: más atajos (5, 15 y 30 min, 1 y 3 horas, esta tarde/noche, mañana, lunes, 1 hora antes, 30 min antes, a la hora límite) y repetición cada X minutos (mínimo 5) o cada X horas, también como atajos ("Cada 5 min", "Cada hora"…).
- [x] **Nombre de usuario**: Ajustes → editar perfil (nombre y @usuario único). Compartir y asignar aceptan `@usuario`; la búsqueda de personas también busca por usuario.
- [x] Migración `20261219000000_usuario_recomendaciones_recordatorios.sql` aplicada en producción (2026-12-19, por Management API) y caché de PostgREST recargada.
- [x] Publicado (APK + web) el 2026-12-19.
- [ ] Revisar en el celular (390×844): manija de arrastre, menú de `#`, botón de calendario en la cabecera.
- [ ] Regenerar `packages/core/src/tipos-db.ts` con `pnpm db:tipos` cuando haya Docker (se editó a mano).

### Exportar e importar mis datos (2026-12-17)

- [x] Ajustes → "Tus datos": "Exportar mis datos" (JSON) e "Importar datos". Lógica en `packages/core/src/respaldo.ts` (no es herramienta de IA), con el JWT del usuario.
- [x] Solo lo propio: listas y grupos del usuario, sus tareas y las de sus listas, bloques, etiquetas, Mi día, plantillas, recordatorios y preferencias. No incluye lo compartido por otros.
- [x] Importar desde la misma cuenta conserva los ids y no duplica (solo crea lo que falta); desde otra cuenta usa ids nuevos. Etiquetas se juntan por nombre.
- [x] En el APK el archivo se guarda con `@capacitor/filesystem` y se abre el menú de compartir (`@capacitor/share`).
- [x] Pruebas con cliente simulado (`packages/core/test/respaldo.test.ts`).
- [ ] Probar en producción: exportar, borrar una tarea de prueba, importar y ver que vuelve.
- [ ] Probar en el APK (necesita `pnpm publicar` para incluir los plugins nuevos).

### Listas y grupos como Microsoft To Do (2026-12-16)

- [x] Modelo: `lista` (tiene tareas), `espacio` = grupo de listas (carpeta, solo en la raíz, sin tareas), `seccion` = columna del tablero dentro de una lista. `proyecto` queda solo por compatibilidad (se guarda como lista). Reglas por trigger en `20261217000000_listas_y_grupos.sql`, que también convierte los datos viejos (las tareas que estaban directo en un grupo pasan a una lista "General").
- [x] Barra lateral: sección "Listas" con grupos plegables y listas; abajo "Nueva lista" + botón de carpeta "Nuevo grupo". Arrastrar una lista sobre un grupo la mete; las secciones ya no salen en la barra.
- [x] Diálogos separados de lista (con selector de grupo) y de grupo (nombre y "Desagrupar listas"). Borrar un grupo deja sus listas sueltas (`borrar_grupo`).
- [x] Selectores de destino de tareas: solo listas (y sus secciones), agrupadas por grupo.
- [x] Probado con PGlite (sin Docker): conversión de datos y reglas.
- [x] `20261217000000_listas_y_grupos.sql` aplicada en producción el 2026-12-19 (solo convirtió 4 listas tipo proyecto a lista; triggers creados).
- [ ] Correr `pnpm db:test` y `pnpm test` con Docker (pgTAP con 5 pruebas nuevas e integración de `borrar_grupo`).
- [ ] Revisar en el celular (390×844) la barra lateral nueva y el arrastre de listas.
- [ ] Más adelante: que cada persona ubique en sus propios grupos las listas que le comparten (hoy el grupo es del dueño de la lista).

### Mejoras pedidas el 2026-12-15 (inspiración: To Do, Keep, Notion; solo funciones)

- [x] Mi día: sol en cada tarea/editor, tabla `prodo.mi_dia` (aplicada en producción), acción `poner_en_hoy`.
- [x] Botón "Editar grupo" en la cabecera del grupo.
- [x] Sugerencias para hoy (quedó de ayer, vence pronto, asignada a ti).
- [x] Fondos sincronizados: 8 incluidos, imágenes propias (bucket `prodo-fondos`), fondo por grupo.
- [x] Widgets Android (Java): Hoy, Nueva tarea, Pendientes, Grupo. Sin probar en dispositivo.
- [ ] Widgets V2: marcar hechas desde el widget y refrescar al cambiar de día sin abrir la app.
- [x] Grupos archivados: ver y restaurar desde la barra lateral.
- [x] Vista tablero en grupos (columnas = secciones).
- [x] Tareas que se repiten (trigger `tareas_repetir`, aplicado en producción). No copia los compartidos directos de la tarea.
- [x] Tareas fijadas (sección "Fijadas" arriba; botón de chincheta en el editor).
- [x] Plantillas: guardar desde Detalles, elegir al crear tarea, borrar en Ajustes; acciones para Claude/Gemini.
- [ ] Pruebas pendientes con Docker: pgTAP para `mi_dia` y Vitest de `poner_en_hoy`.

### Login con usuario, correo y contraseña (2026-12-15)

- [x] `Login.tsx`: formulario "Iniciar sesión" / "Crear cuenta" (nombre de usuario, correo, contraseña de mín. 6, botón para ver la contraseña, errores en español). Se quitó el enlace mágico. El nombre va en `user_metadata.full_name` y `asegurarPerfil()` lo copia a `perfiles.nombre`.
- [x] **Confirm email** desactivado en producción (2026-12-15). Probado contra producción por API: registro entra directo, login, contraseña mala → error, perfil se crea, correo repetido → error, cambio de contraseña OK.
- [ ] Borrar el usuario de prueba `prueba.prodo.1797382799@example.com` (Authentication → Users; el perfil se borra en cascada).
- [x] "¿Olvidaste tu contraseña?" en el login: manda el correo de Supabase (`resetPasswordForEmail`). Al volver, el evento `PASSWORD_RECOVERY` (en `sesion.tsx`, guardado en sessionStorage) muestra `NuevaContrasena.tsx` (contraseña nueva + repetir). Sirve también para los usuarios viejos del enlace mágico, que no tenían contraseña. Con PKCE, el enlace hay que abrirlo en el mismo dispositivo donde se pidió.
- [x] Ajustes → sección **Cuenta** → "Cambiar contraseña" (contraseña nueva + repetir, `updateUser`). Necesita conexión.
- [ ] **Contraseñas de los usuarios que ya existían** (venían del enlace mágico): revisar, con una consulta de solo lectura, quién sigue con la contraseña inicial compartida y darle a cada uno una distinta y aleatoria, entregada en persona. Ninguna contraseña ni su SQL se guarda en el repo.
- [ ] **SMTP (bloqueado):** https://myaccount.google.com/apppasswords sigue diciendo "La opción de configuración que buscas no está disponible para tu cuenta". Revisar: verificación en 2 pasos activa con teléfono/Authenticator (no solo passkey), que no sea cuenta de Workspace ni con Protección Avanzada, o esperar si la cuenta es nueva. Plan B: Brevo (gratis, 300/día): `smtp-relay.brevo.com:587`, usuario `xxxx@smtp-brevo.com` + SMTP key. Mientras no haya SMTP, "¿Olvidaste tu contraseña?" solo funciona para los miembros del equipo de Supabase.
- [ ] Revisar en Supabase → Authentication → **Emails / SMTP Settings** si hay SMTP propio. Sin SMTP propio, Supabase solo manda correos a los miembros del equipo del proyecto y con un límite de unos pocos por hora, así que el correo de recuperación no les llegaría a los demás usuarios. Alternativa gratis: Resend o Brevo como SMTP.
- [ ] Redirect URLs de Supabase deben incluir `https://prodo-one.vercel.app/**` y `com.prodo.app://login` (también las usa la recuperación).
- [ ] Probar en local (necesita Docker + `pnpm db:start`), luego `pnpm publicar` + commit + push.

### Login con Google (abierto el 2026-12-15)

**Problema:** el botón "Continuar con Google" no funciona. El código (`apps/web/src/componentes/Login.tsx`) está bien: el proveedor Google estaba **desactivado** en Supabase de producción (`/auth/v1/settings` → `"google": false`; `/auth/v1/authorize?provider=google` → `400 provider is not enabled`).

**Hecho (Google Cloud):**
- [x] Proyecto `ProDo` creado.
- [x] Pantalla de consentimiento / Google Auth Platform configurada (Externo).
- [x] Dominios autorizados: `prodo-one.vercel.app` y `yjhnaxnglurcairnqtir.supabase.co`.
- [x] Página principal: `https://prodo-one.vercel.app`.

**Falta:**
- [ ] **Publicar la app en Google** ("Público" → "Publicar app"). Ahora está en *Prueba* y avisa: "debes completar la configuración en la página de desarrollo de la marca". Revisar en "Desarrollo de la marca" qué campo falta (probablemente el vínculo a la Política de Privacidad).
  - Alternativa rápida: quedarse en *Prueba* y agregar los Gmail de los usuarios en "Usuarios de prueba" (máx. 100).
- [ ] Si hace falta, crear la página `/privacidad` en la web (qué datos se guardan: nombre, correo, foto, tareas; no se venden), publicarla y poner el enlace en Google.
- [ ] Confirmar que el **cliente OAuth** (tipo Aplicación web) existe con:
  - Origen JS: `https://prodo-one.vercel.app`
  - URI de redirección: `https://yjhnaxnglurcairnqtir.supabase.co/auth/v1/callback`
- [ ] **Supabase → Authentication → Sign In / Providers → Google:** activar y pegar Client ID y Client Secret.
- [ ] **Supabase → Authentication → URL Configuration:**
  - Site URL: `https://prodo-one.vercel.app`
  - Redirect URLs: `https://prodo-one.vercel.app/**` y `com.prodo.app://login` (APK).
- [ ] Verificar: `/auth/v1/settings` debe decir `"google": true`; probar el login en la web (incógnito) y en el APK.
- [ ] Opcional: si Google falla, mostrar un mensaje amable en el login en vez de la página de error JSON.

**Notas:**
- Todo es gratis (OAuth de Google sin facturación; Supabase Free incluye proveedores sociales, 50.000 MAU).
- No subir logo a la pantalla de consentimiento: obliga a verificar la marca (días de espera).

### Iconos PNG desactualizados

- [ ] `apps/web/recursos/icono.png` y los generados en `apps/web/public/` (`icono-192/512`, `icono-maskable-512`, `apple-touch-icon`) tienen el diseño viejo (índigo con punto amarillo). Regenerarlos con el logo actual (cuadrado lima con check, componente `Logo` en `apps/web/src/componentes/ui.tsx`) usando `apps/web/scripts/generar-iconos.mjs`. Afecta al ícono del APK y de la PWA.

## Avisos emergentes en Android (Firebase) — pendiente del usuario

El código ya está (APK, Edge Function `enviar-push`, migración `push_android`). Falta:
1. Crear proyecto en https://console.firebase.google.com (gratis) y agregar app Android `com.prodo.app`.
2. Descargar `google-services.json` → `apps/web/android/app/google-services.json`.
3. Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada → guardar como `firebase-cuenta.json` en la raíz (ignorado por git).
4. Claude: `supabase secrets set FCM_CUENTA_SERVICIO=...`, `pnpm publicar`, commit y push.

## App para Wear OS (2026-12-23, en `master`)

- [x] `apps/wear`: Hoy, listas (con secciones), detalle con casillas, tarea nueva por voz o teclado, Mi día, cuenta.
- [x] Tile "Hoy" y complicación con las pendientes. Funciona sin el teléfono y sin conexión (cola de cambios).
- [x] Pruebas con servidor simulado (20 en verde) y capturas en 192 y 225 dp.
- [x] APK compilado (`pnpm apk:reloj`, no se versiona) e instalado por adb en un Galaxy Watch7 (SM-L310). Abrió en la pantalla de inicio de sesión sin cierres.
- [x] Galaxy Wearable desinstalaba la app al compartir identificador con la del teléfono (causa probable): el reloj usa ahora `com.prodo.app.reloj`.
- [x] Botón "Actualizar" en Hoy y Cuenta; `pnpm publicar` sube el APK del reloj. Probado en el Watch7 el 2026-12-23: apareció y actualizó bien.
- [ ] Confirmar que la app sigue instalada después de la próxima actualización del teléfono.
- [ ] Sin confirmar en el reloj: completar y deshacer, voz y teclado, listas, sin conexión, tile y complicación.
- [x] Recordatorios personales que suenan en el reloj (Hecho / Posponer 10 min), cambiar fecha, añadir punto por voz y vista Próximas. Pruebas en verde.
- [ ] Probar esas cuatro en el Watch7; en especial que un recordatorio suene con la app cerrada y el teléfono lejos.
- [ ] El aviso automático de la tarea (`tareas.recordatorio`) no suena en el reloj, solo los recordatorios personales.
- [ ] Un recordatorio puesto en el teléfono tarda hasta 30 min en llegar al reloj (antes si se abre la app).
- [x] Desde el reloj se crean y quitan recordatorios.
- [x] Pantalla completa en el Watch7, probada el 2026-12-23 con la pantalla apagada. Wear OS no la admite desde la notificación: la app abre la alarma con el permiso `SYSTEM_ALERT_WINDOW` (por adb, una sola vez).
- [ ] Un recordatorio creado en el reloj no suena en el teléfono hasta que se abre ProDo ahí (no hay avisos push: falta Firebase).
- [x] Teléfono (S25U): la pantalla completa funciona; la alarma se programa al crear el recordatorio (probado el 2026-12-23).
- [ ] Tablet S8: no sale a pantalla completa. Falta saber si usa el APK, sus permisos y si funciona "Probar recordatorio".
- [ ] Entrar sin escribir la contraseña en el reloj (código o aprobación desde el teléfono).
