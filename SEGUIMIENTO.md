# Seguimiento de ProDo

Pendientes y estado de tareas abiertas. Lo más reciente arriba.

## Pendiente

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
- [ ] **Poner la contraseña `temporal` a los usuarios que ya existían** (los de `prodo.perfiles` sin contraseña) con el SQL de abajo, en el SQL Editor de producción. Avisarles que entren con `temporal` y la cambien en Ajustes → Cuenta.
  ```sql
  -- 1) Ver a quiénes afecta
  select u.email from auth.users u
  where coalesce(u.encrypted_password, '') = ''
    and exists (select 1 from prodo.perfiles p where p.id = u.id);
  -- 2) Ponerles la contraseña
  update auth.users u
  set encrypted_password = extensions.crypt('temporal', extensions.gen_salt('bf')),
      updated_at = now()
  where coalesce(u.encrypted_password, '') = ''
    and exists (select 1 from prodo.perfiles p where p.id = u.id);
  ```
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
