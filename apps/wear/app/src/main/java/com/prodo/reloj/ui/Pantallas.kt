package com.prodo.reloj.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnScope
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.Card
import androidx.wear.compose.material3.CardDefaults
import androidx.wear.compose.material3.CircularProgressIndicator
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.ListHeader
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.SurfaceTransformation
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.lazy.TransformationSpec
import androidx.wear.compose.material3.lazy.rememberTransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight
import com.prodo.reloj.R
import com.prodo.reloj.datos.Actualizador
import com.prodo.reloj.datos.Grupo
import com.prodo.reloj.datos.Pendiente
import com.prodo.reloj.datos.Repositorio
import com.prodo.reloj.datos.SIN_LISTA
import com.prodo.reloj.datos.Tarea
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.TemporalAdjusters

/** Lista con título, avisos de conexión y (opcional) botón de borde. Base de todas las pantallas. */
@Composable
internal fun Pantalla(
    titulo: String,
    repo: Repositorio,
    boton: Pair<String, () -> Unit>? = null,
    botonActivo: Boolean = true,
    contenido: TransformingLazyColumnScope.(TransformationSpec) -> Unit,
) {
    val estado = rememberTransformingLazyColumnState()
    val spec = rememberTransformationSpec()
    val sinRed by repo.sinRed.collectAsStateWithLifecycle()
    val aviso by repo.aviso.collectAsStateWithLifecycle()
    val cola by repo.cola.collectAsStateWithLifecycle()
    val lista: @Composable (PaddingValues) -> Unit = { margen ->
        TransformingLazyColumn(state = estado, contentPadding = margen) {
            item {
                ListHeader(Modifier.fillMaxWidth().transformedHeight(this, spec), transformation = SurfaceTransformation(spec)) {
                    Text(titulo, color = Tinta.lima, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, maxLines = 2)
                }
            }
            aviso?.let { a -> item { FilaBoton(a, spec, detalle = "Toca para cerrar", punto = Tinta.vencida) { repo.cerrarAviso() } } }
            if (sinRed) item {
                NotaPequena(if (cola.isEmpty()) "Sin conexión" else "Sin conexión · ${cola.size} por enviar")
            }
            contenido(spec)
        }
    }
    if (boton == null) ScreenScaffold(estado) { lista(it) }
    else ScreenScaffold(estado, edgeButton = {
        EdgeButton(onClick = boton.second, enabled = botonActivo) { Text(boton.first, fontWeight = FontWeight.SemiBold) }
    }) { lista(it) }
}

/** Carga al mostrarse y cada minuto mientras la pantalla siga encendida. */
@Composable
private fun CargarVisible(clave: Any?, cargar: suspend () -> Unit) {
    val ciclo = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(clave) {
        ciclo.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                cargar()
                delay(60_000)
            }
        }
    }
}

@Composable
private fun Girando() = Column(Modifier.fillMaxWidth().padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
    CircularProgressIndicator(Modifier.size(28.dp))
}

/** Botón "Actualizar": solo aparece cuando hay una versión más nueva publicada. */
@Composable
private fun rememberActualizacion(actualizador: Actualizador?): (TransformingLazyColumnScope.(TransformationSpec) -> Unit) {
    if (actualizador == null) return {}
    val estado by actualizador.estado.collectAsStateWithLifecycle()
    val alcance = rememberCoroutineScope()
    CargarVisible(actualizador) { actualizador.buscar() }
    return { spec ->
        if (estado.hayNueva) item(key = "actualizar") {
            FilaBoton(
                if (estado.ocupado) "Descargando" else "Actualizar", spec, R.drawable.ic_actualizar,
                detalle = if (estado.ocupado) null else "Hay una versión nueva", activo = true,
            ) { alcance.launch { actualizador.actualizar() } }
        }
        estado.aviso?.let { a -> item(key = "actualizar-aviso") { NotaPequena(a, Tinta.vencida) } }
    }
}

// ---------- Hoy ----------

@Composable
fun Hoy(repo: Repositorio, abrir: (String) -> Unit, nueva: () -> Unit, listas: () -> Unit, cuenta: () -> Unit, actualizador: Actualizador? = null, proximas: () -> Unit = {}) {
    val actualizar = rememberActualizacion(actualizador)
    val tareas by repo.hoy.collectAsStateWithLifecycle()
    CargarVisible(Unit) { repo.cargarHoy() }
    Pantalla("Hoy", repo, boton = "Nueva" to nueva) { spec ->
        actualizar(spec)
        val l = tareas
        when {
            l == null -> item { Girando() }
            l.isEmpty() -> item { Mensaje("Todo listo por hoy", "Lo que venza hoy o pongas en Hoy aparece aquí.") }
            else -> items(l, key = { it.id }) { t -> FilaTarea(t, spec, { repo.completar(t, it) }) { abrir(t.id) } }
        }
        item(key = "ir-proximas") { FilaBoton("Próximas", spec, R.drawable.ic_calendario, alTocar = proximas) }
        item(key = "ir-listas") { FilaBoton("Listas", spec, R.drawable.ic_lista, alTocar = listas) }
        item(key = "ir-cuenta") { FilaBoton("Cuenta", spec, R.drawable.ic_persona, alTocar = cuenta) }
    }
}

// ---------- Próximas ----------

@Composable
fun Proximas(repo: Repositorio, abrir: (String) -> Unit) {
    val tareas by repo.proximas.collectAsStateWithLifecycle()
    CargarVisible(Unit) { repo.cargarProximas() }
    Pantalla("Próximas", repo) { spec ->
        val l = tareas
        when {
            l == null -> item { Girando() }
            l.isEmpty() -> item { Mensaje("Semana despejada", "Lo que venza en los próximos 7 días aparece aquí.") }
            else -> l.groupBy { it.fechaLimite!!.atZone(ZoneId.systemDefault()).toLocalDate() }.forEach { (dia, delDia) ->
                item(key = "dia:$dia") { NotaPequena(nombreDia(dia), Tinta.texto2) }
                items(delDia, key = { it.id }) { t -> FilaTarea(t, spec, { repo.completar(t, it) }) { abrir(t.id) } }
            }
        }
    }
}

// ---------- Listas ----------

/** Listas sueltas primero y luego cada grupo con las suyas, como en la barra lateral de la web. */
private fun ordenadas(grupos: List<Grupo>): List<Pair<String?, List<Grupo>>> {
    val espacios = grupos.filter { it.tipo == "espacio" }
    val ids = espacios.mapTo(HashSet()) { it.id }
    val listas = grupos.filter { it.tipo == "lista" || it.tipo == "proyecto" }
    return listOf(null to listas.filter { it.padreId !in ids }) +
        espacios.map { e -> e.nombre to listas.filter { it.padreId == e.id } }.filter { it.second.isNotEmpty() }
}

@Composable
fun Listas(repo: Repositorio, abrir: (String) -> Unit) {
    val grupos by repo.grupos.collectAsStateWithLifecycle()
    CargarVisible(Unit) { repo.cargarGrupos() }
    Pantalla("Listas", repo) { spec ->
        item(key = SIN_LISTA) { FilaBoton("Sin lista", spec, punto = Tinta.casilla) { abrir(SIN_LISTA) } }
        val g = grupos
        if (g == null) item { Girando() }
        else ordenadas(g).forEach { (grupo, listas) ->
            if (grupo != null) item(key = "g:$grupo:${listas.first().id}") { NotaPequena(grupo, Tinta.texto2) }
            items(listas, key = { it.id }) { l ->
                FilaBoton(l.nombre, spec, punto = colorApp(l.color) ?: Tinta.casilla) { abrir(l.id) }
            }
        }
    }
}

@Composable
fun Lista(repo: Repositorio, id: String, abrir: (String) -> Unit, nueva: () -> Unit) {
    val grupos by repo.grupos.collectAsStateWithLifecycle()
    val todas by repo.porLista.collectAsStateWithLifecycle()
    LaunchedEffect(id) { repo.abrirLista(id) }
    CargarVisible(id) { repo.cargarLista(id) }
    val nombre = if (id == SIN_LISTA) "Sin lista" else grupos?.find { it.id == id }?.nombre ?: "Lista"
    val secciones = remember(todas, grupos) { repo.secciones(id, todas) }
    Pantalla(nombre, repo, boton = "Nueva" to nueva) { spec ->
        when {
            id !in todas -> item { Girando() }
            secciones.isEmpty() -> item { Mensaje("Nada pendiente", "Crea la primera tarea con Nueva.") }
            else -> secciones.forEach { s ->
                if (s.nombre != null) item { NotaPequena(s.nombre, Tinta.texto2) }
                items(s.tareas, key = { it.id }) { t -> FilaTarea(t, spec, { repo.completar(t, it) }) { abrir(t.id) } }
            }
        }
    }
}

// ---------- Detalle ----------

@Composable
fun DetalleTarea(repo: Repositorio, id: String, recordar: () -> Unit = {}) {
    val recordatorios by repo.recordatorios.collectAsStateWithLifecycle()
    // La cuenta regresiva se renueva sola mientras se mira
    val ahora by produceState(Instant.now()) {
        while (true) {
            delay(15_000)
            value = Instant.now()
        }
    }
    var porQuitar by remember { mutableStateOf<String?>(null) }
    val hoy by repo.hoy.collectAsStateWithLifecycle()
    val listas by repo.porLista.collectAsStateWithLifecycle()
    val miDia by repo.miDia.collectAsStateWithLifecycle()
    val bloques by repo.bloques.collectAsStateWithLifecycle()
    val sinRed by repo.sinRed.collectAsStateWithLifecycle()
    val proximas by repo.proximas.collectAsStateWithLifecycle()
    val movidas by repo.movidas.collectAsStateWithLifecycle()
    val cola by repo.cola.collectAsStateWithLifecycle()
    val dictarPunto = rememberDictado("Punto nuevo") { repo.agregarPunto(id, it) }
    // Si sale de las listas mientras se ve (por ejemplo, la completó otra persona), se conserva la última
    var ultima by remember { mutableStateOf<Tarea?>(null) }
    val t = remember(hoy, listas, proximas, movidas) { repo.tarea(id) ?: ultima?.copy(completada = true) }
    LaunchedEffect(t) { if (t != null) ultima = t }
    LaunchedEffect(id) { repo.abrirTarea(id) }
    CargarVisible(id) { repo.cargarBloques(id) }
    if (t == null) return Pantalla("Tarea", repo) { item { Mensaje("Esta tarea ya no está") } }

    Pantalla(
        t.titulo, repo,
        boton = (if (t.completada) "Reabrir" else "Completar") to { repo.completar(t, !t.completada) },
    ) { spec ->
        t.fechaLimite?.let { f ->
            item {
                val repite = if (t.repetir != null) " · Se repite" else ""
                NotaPequena((if (t.vencida()) "Venció: " else "") + fechaCorta(f) + repite, if (t.vencida()) Tinta.vencida else Tinta.texto2)
            }
        }
        val lista = bloques[id]
        if (lista == null) {
            item { if (sinRed) NotaPequena("El contenido se verá al volver la conexión.") else Girando() }
            // Sin el contenido cargado, lo dictado igual se ve, para no repetirlo
            items(cola.filter { it.tipo == Pendiente.Tipo.BLOQUE && it.fecha == id }, key = { "nuevo:${it.id}" }) {
                NotaPequena("Por enviar: ${it.texto.orEmpty()}", Tinta.texto2)
            }
        }
        else items(lista, key = { it.id }) { b ->
            val sangria = Modifier.padding(start = (b.nivel * 8).dp)
            when (b.tipo) {
                "checkbox" -> Card(
                    onClick = { repo.marcar(id, b, !b.marcado) },
                    modifier = sangria.fillMaxWidth().transformedHeight(this, spec).heightIn(min = 48.dp),
                    transformation = SurfaceTransformation(spec),
                    colors = CardDefaults.cardColors(containerColor = Tinta.superficie),
                    contentPadding = PaddingValues(end = 14.dp),
                ) {
                    Row(Modifier.heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                        Casilla(b.marcado, { repo.marcar(id, b, it) }, sinMarcas(b.contenido), null, RoundedCornerShape(7.dp))
                        Text(
                            sinMarcas(b.contenido), Modifier.weight(1f).padding(vertical = 8.dp),
                            color = if (b.marcado) Tinta.tenue else Tinta.texto,
                            textDecoration = if (b.marcado) TextDecoration.LineThrough else null,
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                }
                "titulo" -> Text(sinMarcas(b.contenido), sangria.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp), style = MaterialTheme.typography.titleMedium)
                "texto" -> if (b.contenido.isNotBlank()) Text(sinMarcas(b.contenido), sangria.fillMaxWidth().padding(horizontal = 12.dp), color = Tinta.texto2, style = MaterialTheme.typography.bodyMedium)
            }
        }
        if (!t.completada) {
            items(recordatorios.filter { it.tareaId == id }, key = { "aviso:${it.id}" }) { r ->
                val quitar = porQuitar == r.id
                FilaBoton(
                    if (quitar) "Sí, quitar" else fechaHora(r.cuando), spec, R.drawable.ic_campana,
                    // Recién creado, "ahora" puede ir unos segundos atrás
                    detalle = if (quitar) fechaHora(r.cuando) else cuantoFalta(r.cuando, maxOf(ahora, Instant.now())),
                ) { if (quitar) repo.quitarRecordatorio(r) else porQuitar = r.id }
            }
            item(key = "recordarme") { FilaBoton("Recordarme", spec, R.drawable.ic_campana, alTocar = recordar) }
        }
        if (!t.completada) item(key = "punto") { FilaBoton("Añadir punto", spec, R.drawable.ic_mas, alTocar = dictarPunto) }
        if (!t.completada && (id in miDia || !repo.venceHoy(t))) item(key = "mi-dia") {
            val puesta = id in miDia
            FilaBoton(if (puesta) "Quitar de Hoy" else "Poner en Hoy", spec, R.drawable.ic_sol) { repo.ponerEnHoy(t, !puesta) }
        }
        if (!t.completada) {
            val hoyEs = LocalDate.now()
            val dias = listOf(
                "Para mañana" to hoyEs.plusDays(1),
                "Para el lunes" to hoyEs.with(TemporalAdjusters.next(DayOfWeek.MONDAY)),
                "Sin fecha" to null,
            )
            item(key = "cambiar-fecha") { NotaPequena("Cambiar fecha", Tinta.texto2) }
            items(dias, key = { "fecha:${it.first}" }) { (texto, dia) ->
                if (dia != null || t.fechaLimite != null) {
                    FilaBoton(texto, spec, R.drawable.ic_calendario) { repo.cambiarFecha(t, dia) }
                }
            }
        }
    }
}

// ---------- Nueva ----------

private enum class Cuando(val texto: String, val dias: Long?) { HOY("Hoy", 0), MANANA("Mañana", 1), SIN("Sin fecha", null) }

@Composable
fun Nueva(repo: Repositorio, destino: String, cerrar: () -> Unit) {
    var titulo by rememberSaveable { mutableStateOf("") }
    var cuando by rememberSaveable { mutableStateOf(if (destino == "hoy") Cuando.HOY else Cuando.SIN) }
    var pedido by rememberSaveable { mutableStateOf(false) }
    val dictar = rememberDictado("¿Qué hay que hacer?") { titulo = it }
    // Se abre directo la voz/teclado: en el reloj lo primero es decir la tarea
    LaunchedEffect(Unit) {
        if (!pedido) {
            pedido = true
            dictar()
        }
    }
    val grupo = destino.takeIf { it != "hoy" && it != SIN_LISTA }
    Pantalla(
        "Nueva tarea", repo, botonActivo = titulo.isNotBlank(),
        boton = "Guardar" to {
            repo.crear(titulo, cuando.dias?.let { LocalDate.now(ZoneId.systemDefault()).plusDays(it) }, grupo)
            cerrar()
        },
    ) { spec ->
        item { FilaBoton(titulo.ifBlank { "Decir o escribir" }, spec, if (titulo.isBlank()) R.drawable.ic_mas else null, detalle = if (titulo.isBlank()) null else "Toca para cambiar", alTocar = dictar) }
        items(Cuando.entries, key = { it.name }) { c ->
            FilaBoton(c.texto, spec, if (cuando == c) R.drawable.ic_check else null, activo = cuando == c) { cuando = c }
        }
    }
}

// ---------- Cuenta ----------

@Composable
fun Cuenta(repo: Repositorio, actualizador: Actualizador? = null) {
    val actualizar = rememberActualizacion(actualizador)
    val usuario by repo.usuario.collectAsStateWithLifecycle()
    val cola by repo.cola.collectAsStateWithLifecycle()
    val cargando by repo.cargando.collectAsStateWithLifecycle()
    var confirmar by remember { mutableStateOf(false) }
    val alcance = rememberCoroutineScope()
    Pantalla("Cuenta", repo) { spec ->
        item { NotaPequena(usuario?.correo.orEmpty(), Tinta.texto2) }
        actualizar(spec)
        item { FilaBoton(if (cargando) "Sincronizando" else "Sincronizar", spec, R.drawable.ic_actualizar) { alcance.launch { repo.cargarHoy() } } }
        item {
            FilaBoton(
                if (confirmar) "Sí, cerrar sesión" else "Cerrar sesión", spec, R.drawable.ic_salir,
                detalle = when {
                    !confirmar -> null
                    cola.isNotEmpty() -> "Se pierden ${cola.size} cambios sin enviar"
                    else -> "Solo en este reloj"
                },
            ) { if (confirmar) alcance.launch { repo.salir() } else confirmar = true }
        }
    }
}

/** La nota se guarda con marcas (**negrita**, # título…): en el reloj se muestra solo el texto. */
internal fun sinMarcas(nota: String): String =
    Regex("""\\([\\*~+=|#\-.])|\*\*|~~|\+\+|==|\*(?=\S)|(?<=\S)\*|(?m)^#{1,3} |(?m)^---$""")
        .replace(nota) { m -> m.groups[1]?.value?.takeIf { it != "|" }.orEmpty() }
