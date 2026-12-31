# Widget de iPhone: qué ofrece ProDo

Para quien mantiene el widget. Todos los datos de ejemplo son inventados.
Verificado leyendo `packages/core/src/acciones/widget.ts`, `apps/mcp/src/nucleo.ts`, `packages/core/src/cuentas.ts` y `apps/web/src/app/abrir/page.tsx`. Disponible cuando se publique (ver `SEGUIMIENTO_WIDGET_IPHONE.md`).

## Qué cambiar en el widget

1. Una sola llamada por actualización: `resumen_widget` (sustituye a `buscar_tareas` + `listar_grupos`).
2. Completar sigue siendo `completar_tarea` con `{ "cuenta": "Lili", "id": "<uuid>" }`. Repetir la llamada no crea otra repetición ni avisa de nuevo.
3. El botón "Abrir ProDo" apunta a `https://prodo-one.vercel.app/abrir`.

## `resumen_widget`

- Solo lectura (`readOnlyHint: true`), solo MCP (el chat de Gemini no la tiene).
- Argumentos: ninguno propio. `cuenta` (alias, por ejemplo `"Lili"`) es obligatorio si hay cuentas vinculadas.
- La respuesta llega como texto JSON en `content[0].text` y, además, igual en `structuredContent`.

**Con `cuenta`, los datos vienen envueltos:** `{ "cuenta": "Lili", "resultado": { ... } }`. Sin cuentas vinculadas llega el objeto directamente. El widget debe usar `r.resultado ?? r`.

```json
{
  "cuenta": "Lili",
  "resultado": {
    "version": 1,
    "dia": "2026-12-31",
    "zona_horaria": "America/Panama",
    "apariencia": { "tema": "sistema", "tema_claro": "papel", "tema_oscuro": "bosque", "acento": "coral" },
    "listas": [
      { "id": "11111111-1111-4111-8111-111111111111", "nombre": "Personal", "color": "azul", "grupo": null, "pendientes": 2 },
      { "id": "22222222-2222-4222-8222-222222222222", "nombre": "Compras", "color": "verde", "grupo": "Casa", "pendientes": 1 }
    ],
    "sueltas": 1,
    "hoy": [
      "aaaaaaaa-0000-4000-8000-000000000002",
      "aaaaaaaa-0000-4000-8000-000000000003"
    ],
    "tareas": [
      { "id": "aaaaaaaa-0000-4000-8000-000000000001", "titulo": "Renovar el pasaporte", "color": "ninguno", "lista_id": "11111111-1111-4111-8111-111111111111", "fecha_limite": null, "vencida": false, "en_hoy": false, "fijada": true },
      { "id": "aaaaaaaa-0000-4000-8000-000000000002", "titulo": "Pagar la luz", "color": "rojo", "lista_id": "11111111-1111-4111-8111-111111111111", "fecha_limite": "2026-12-30T22:00:00+00:00", "vencida": true, "en_hoy": false, "fijada": false },
      { "id": "aaaaaaaa-0000-4000-8000-000000000003", "titulo": "Comprar uvas", "color": "verde", "lista_id": "22222222-2222-4222-8222-222222222222", "fecha_limite": null, "vencida": false, "en_hoy": true, "fijada": false },
      { "id": "aaaaaaaa-0000-4000-8000-000000000004", "titulo": "Llamar al taller", "color": "ninguno", "lista_id": null, "fecha_limite": null, "vencida": false, "en_hoy": false, "fijada": false }
    ],
    "truncado": false
  }
}
```

### Campos

| Campo | Significado |
|---|---|
| `version` | `1`. Los cambios futuros solo agregan campos. |
| `dia` | Fecha local de la persona (`AAAA-MM-DD`) según `zona_horaria` (por defecto `America/Panama`). |
| `apariencia` | Siempre presente con los cuatro campos. Si la persona no la ha subido o no se pudo leer: `oscuro` / `claro` / `oscuro` / `lima`. |
| `listas` | En el orden del menú lateral, sin archivadas ni secciones. `grupo` es el nombre del grupo que la contiene, o `null`. |
| `listas[].pendientes` | Total real, calculado antes de recortar. Incluye las tareas de sus secciones. |
| `sueltas` | Pendientes sin lista, o en una lista que la persona no ve. |
| `hoy` | Ids, en orden: primero las que vencen hoy o antes (por fecha límite), después las que solo están en "Mi día". Todas están en `tareas`. |
| `tareas` | Solo pendientes. Fijadas primero, luego por posición. Máximo 150. |
| `titulo` | Cortado a 200 caracteres (termina en `…`). |
| `lista_id` | La lista madre (nunca la sección), o `null`. |
| `fecha_limite` | ISO 8601 con zona, o `null`. |
| `vencida` | La fecha límite ya pasó en el momento de la consulta (puede ser `true` en una tarea de hoy). |
| `en_hoy` | `true` solo si está en "Mi día" (el sol). Para saber si sale en la vista Hoy, mirar `hoy`. |
| `truncado` | `true` si quedaron tareas fuera. Las de Hoy se conservan primero (si hubiera más de 150 de Hoy, también se recortan). |

Las tareas de listas archivadas solo aparecen si están en Hoy. No se envían bloques, notas, correos ni ids de otras personas.

`buscar_tareas` sigue igual y ahora agrega `en_hoy: boolean` a cada tarea.

## Temas y acentos

`apariencia.tema` es un id de tema o `"sistema"`. Con `"sistema"`, usar `tema_claro` o `tema_oscuro` según el modo del iPhone.

| Tema | Tipo | `bg` | `surface` | `line` | `text` | `text-2` | `muted` |
|---|---|---|---|---|---|---|---|
| `claro` | claro | #f6f6f1 | #ffffff | #e3e3da | #16161a | #3f3f46 | #6c6c66 |
| `papel` | claro | #f4efe3 | #fbf8f0 | #e0d7c3 | #1d2230 | #3b4152 | #655f50 |
| `sepia` | claro | #ecdfc6 | #f5ead5 | #dbcaa8 | #33240f | #4f3b22 | #644f34 |
| `contraste-claro` | claro | #ffffff | #ffffff | #6b6b66 | #000000 | #1a1a1a | #3d3d3a |
| `oscuro` | oscuro | #0b0b0d | #131316 | #24242a | #ededef | #b4b4bc | #8a8a94 |
| `grafito` | oscuro | #0f141a | #161c24 | #222b36 | #e6ebf1 | #aeb8c4 | #8794a3 |
| `bosque` | oscuro | #0c1612 | #12201a | #1d3128 | #e7efe9 | #b0c2b7 | #86a093 |
| `amoled` | oscuro | #000000 | #0c0c0d | #1d1d20 | #f2f2f0 | #b8b8bd | #8c8c95 |
| `contraste-oscuro` | oscuro | #000000 | #0a0a0a | #9a9a94 | #ffffff | #f0f0f0 | #cfcfca |

`accent` es el relleno, `ink` lo que va encima del relleno y `text` el acento usado como texto sobre el fondo.

| Acento | Claro `accent` | Claro `ink` | Claro `text` | Oscuro `accent` | Oscuro `ink` | Oscuro `text` |
|---|---|---|---|---|---|---|
| `lima` | #d4f25a | #16180b | #4d6400 | #d4f25a | #0b0b0d | #d4f25a |
| `menta` | #4fd1a5 | #08140f | #0b6e4f | #4fd1a5 | #08140f | #4fd1a5 |
| `cielo` | #5ab8ff | #06121c | #0a5fa3 | #5ab8ff | #06121c | #5ab8ff |
| `lavanda` | #b4a2ff | #120d24 | #5537c4 | #b4a2ff | #120d24 | #b4a2ff |
| `rosa` | #f472b6 | #1f0714 | #a8216a | #f472b6 | #1f0714 | #f58cc4 |
| `coral` | #ff7a59 | #1f0a04 | #b2391a | #ff7a59 | #1f0a04 | #ff8f73 |
| `ambar` | #f5b841 | #1c1303 | #8a5800 | #f5b841 | #1c1303 | #f5b841 |
| `neutro` | #2a2a30 | #f6f6f1 | #16161a | #e9e6dc | #0b0b0d | #e9e6dc |

En `sepia` y en los dos temas de alto contraste, la app usa textos de acento más fuertes (ver `apps/web/src/app/globals.css`, que es la fuente de estos valores).

Colores de listas y tareas (`color`):

| `color` | Temas claros | Temas oscuros |
|---|---|---|
| `ninguno` | usar `line` | usar `line` |
| `rojo` | #dc3b3b | #ff6b6b |
| `naranja` | #e0573a | #ff7a59 |
| `amarillo` | #d1931a | #f5b841 |
| `verde` | #1fa37a | #4fd1a5 |
| `azul` | #1f8fe0 | #5ab8ff |
| `morado` | #7c5ce0 | #a78bfa |
| `rosado` | #d64592 | #f472b6 |
| `gris` | #7c7c86 | #8a8a94 |

## `/abrir`

`https://prodo-one.vercel.app/abrir`

- En iPhone o iPad dentro de Safari: intenta `webapp://prodo-one.vercel.app/?vista=hoy` y muestra "Abrir ProDo" y "Seguir en Safari".
- Dentro de la app instalada, en Android o computadora: va directo a la app web.
- Parámetros opcionales: `vista` (`hoy`, `proximas`, `asignadas`, `bandeja`, `compartidas`, `todas`, `estadisticas`), `grupo` (UUID de una lista, tiene prioridad sobre `vista`) y `tarea` (UUID). Lo que no sea válido se ignora. No acepta URL de destino.

`webapp://` no está probado en un iPhone real; puede abrir siempre la pantalla inicial e ignorar la ruta.

## Probar en el iPhone

Después de publicar:

1. En Safari, abrir `https://prodo-one.vercel.app`, Compartir, "Añadir a pantalla de inicio". Abrir esa app e iniciar sesión (no comparte sesión con Safari).
2. En la app: Ajustes, Apariencia, elegir Papel y acento Coral. Pedir en el chat del widget que actualice: debe verse igual. Repetir con un tema oscuro y con "Sistema" cambiando el modo del iPhone.
3. Poner con el sol una tarea sin fecha. Tras actualizar el widget debe salir en Hoy.
4. Completar una tarea desde el widget, tocando dos veces rápido. Debe quedar completada una vez; si se repite, solo una repetición nueva.
5. Tocar "Abrir ProDo" en el widget. Anotar: si abre la app instalada o se queda en Safari, si se abre sola o hace falta el botón, y si llega a Hoy. Probar `/abrir?tarea=<uuid>` y anotar si respeta la ruta.
6. En modo avión, abrir la app: deben verse las tareas. Completar una, quitar el modo avión y comprobar que se envía.
7. En la app instalada: Ajustes, "Activar en este dispositivo". Pedirse un recordatorio a dos minutos, cerrar la app, tocar el aviso y anotar si abre la tarea.
8. Con un tema claro, mirar si se lee la hora de la barra de estado.
9. Tocar "+" y escribir notas: comprobar que no haga zoom y que el botón de guardar quede sobre el teclado.
10. Dejar la app abierta hasta el día siguiente y volver: la fecha y Hoy deben ser los del nuevo día.
11. Cerrar sesión y enviar un aviso a esa cuenta: hoy se espera que siga llegando (hallazgo 2 de `REVISION_IOS.md`).
12. En la app de la cuenta vinculada, revisar "Actividad en mi cuenta": no deben salir las lecturas del widget, sí las tareas completadas.
