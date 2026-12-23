package com.prodo.reloj.datos

import android.content.SharedPreferences
import androidx.core.content.edit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.util.UUID

/** Lo que se ve en una lista: la lista o una de sus secciones, con sus tareas. */
data class Seccion(val nombre: String?, val tareas: List<Tarea>)

/**
 * Datos del reloj. La pantalla siempre lee de aquí: al abrir muestra lo guardado y luego se actualiza.
 * Las escrituras se ven al instante, quedan en una cola guardada y se envían cuando hay conexión.
 * Todo el estado se toca desde el hilo de [alcance] (el principal).
 */
class Repositorio(
    private val api: Api,
    private val prefs: SharedPreferences,
    private val alcance: CoroutineScope,
    /** Tiempo para arrepentirse antes de avisar al servidor que una tarea se completó. */
    private val esperaMs: Long = 3_000,
    private val alCambiarHoy: () -> Unit = {},
    private val alCambiarRecordatorios: (List<Recordatorio>) -> Unit = {},
) {
    val usuario get() = api.usuario
    val configurado get() = api.configurado

    private val _hoy = MutableStateFlow(leerLista("hoy", Tarea::de))
    val hoy: StateFlow<List<Tarea>?> = _hoy

    /** Ids que la persona puso en "Mi día" hoy. */
    private val _miDia = MutableStateFlow(prefs.getStringSet("mi_dia", null)?.toSet().orEmpty())
    val miDia: StateFlow<Set<String>> = _miDia

    private val _grupos = MutableStateFlow(leerLista("grupos", Grupo::de))
    val grupos: StateFlow<List<Grupo>?> = _grupos

    /** Tareas por lista (o sección); [SIN_LISTA] para las sueltas. */
    private val _porLista = MutableStateFlow<Map<String, List<Tarea>>>(emptyMap())
    val porLista: StateFlow<Map<String, List<Tarea>>> = _porLista

    private val _bloques = MutableStateFlow<Map<String, List<Bloque>>>(emptyMap())
    val bloques: StateFlow<Map<String, List<Bloque>>> = _bloques

    /** Lo que vence en los próximos 7 días, sin contar hoy. */
    private val _proximas = MutableStateFlow(leerLista("proximas", Tarea::de))
    val proximas: StateFlow<List<Tarea>?> = _proximas

    private val _recordatorios = MutableStateFlow(leerLista("recordatorios", Recordatorio::de).orEmpty())
    val recordatorios: StateFlow<List<Recordatorio>> = _recordatorios

    /** Tareas que cambiaron de fecha y quizá ya no salen en ninguna lista: su detalle sigue abierto. */
    private val _movidas = MutableStateFlow<Map<String, Tarea>>(emptyMap())
    val movidas: StateFlow<Map<String, Tarea>> = _movidas

    /** "Posponer 10 min": avisos locales, guardados para que sobrevivan a un reinicio. */
    private var pospuestos = leerLista("pospuestos", Recordatorio::de).orEmpty()

    /** id@hora de los que ya sonaron, para no repetirlos si el servidor aún no se enteró. */
    private var sonados = prefs.getStringSet("sonados", null)?.toList().orEmpty()

    /** Recordatorios de tareas recién completadas: vuelven si se deshace. */
    private val callados = HashMap<String, Pair<List<Recordatorio>, List<Recordatorio>>>()

    private val _sinRed = MutableStateFlow(false)
    val sinRed: StateFlow<Boolean> = _sinRed

    private val _cargando = MutableStateFlow(false)
    val cargando: StateFlow<Boolean> = _cargando

    private val _aviso = MutableStateFlow<String?>(null)
    val aviso: StateFlow<String?> = _aviso

    private val _cola = MutableStateFlow(leerLista("cola", Pendiente::de).orEmpty())
    val cola: StateFlow<List<Pendiente>> = _cola

    /** El envío y la lectura van de a uno: así una respuesta vieja no pisa un cambio nuevo. */
    private val turno = Mutex()
    private var enviandoUid: String? = null
    private var envio: Job? = null

    /** Completadas hace un momento: siguen a la vista, tachadas, para poder deshacer. */
    private val recientes = LinkedHashMap<String, Tarea>()

    // ---------- Sesión ----------

    suspend fun entrar(identificador: String, contrasena: String) {
        api.entrar(identificador.trim(), contrasena)
        cargarHoy()
    }

    suspend fun salir() {
        envio?.cancel()
        borrarDatos()
        api.salir()
    }

    private fun borrarDatos() {
        prefs.edit { clear() }
        recientes.clear()
        _movidas.value = emptyMap()
        pospuestos = emptyList()
        sonados = emptyList()
        callados.clear()
        _proximas.value = null
        _recordatorios.value = emptyList()
        alCambiarRecordatorios(emptyList())
        _hoy.value = null
        _miDia.value = emptySet()
        _grupos.value = null
        _porLista.value = emptyMap()
        _bloques.value = emptyMap()
        _cola.value = emptyList()
        _aviso.value = null
        alCambiarHoy()
    }

    fun cerrarAviso() {
        _aviso.value = null
    }

    // ---------- Lectura ----------

    /** Hoy = vencen hoy o antes + las de "Mi día" (igual que la web). Devuelve si se pudo. */
    suspend fun cargarHoy(): Boolean = conRed {
        val dia = LocalDate.now().toString()
        val porFecha = api.leer(
            "tareas", "select" to CAMPOS_TAREA, "completada" to "eq.false",
            "fecha_limite" to "lt.${inicioDe(LocalDate.now().plusDays(1))}",
            "order" to "fecha_limite", "limit" to "100",
        ).lista(Tarea::de)
        val filas = api.leer("mi_dia", "select" to "tareas($CAMPOS_TAREA)", "fecha" to "eq.$dia")
        // tareas llega null si la persona ya no tiene acceso (RLS)
        val mias = List(filas.length()) { filas.getJSONObject(it).optJSONObject("tareas") }
            .filterNotNull().map(Tarea::de)
        val ids = porFecha.mapTo(HashSet()) { it.id }
        _miDia.value = _cola.value.filter { it.tipo == Pendiente.Tipo.HOY }
            .fold(mias.mapTo(HashSet()) { it.id }) { s, p -> if (p.valor) s.add(p.id) else s.remove(p.id); s }
        fijarHoy(conPendientes(porFecha + mias.filter { it.id !in ids && !it.completada }) { esDeHoy(it) })
        fijarRecordatorios(
            conAvisosPendientes(
                api.leer(
                    "recordatorios", "select" to CAMPOS_RECORDATORIO, "enviado" to "eq.false",
                    "tareas.completada" to "eq.false", "order" to "cuando", "limit" to "50",
                ).lista(Recordatorio::de),
            ),
        )
    }

    suspend fun cargarProximas(): Boolean = conRed {
        val manana = LocalDate.now().plusDays(1)
        val tareas = api.leer(
            "tareas", "select" to CAMPOS_TAREA, "completada" to "eq.false",
            "fecha_limite" to "gte.${inicioDe(manana)}", "fecha_limite" to "lt.${inicioDe(manana.plusDays(7))}",
            "order" to "fecha_limite", "limit" to "100",
        ).lista(Tarea::de)
        fijarProximas(conPendientes(tareas, ::esProxima))
    }

    suspend fun cargarGrupos(): Boolean = conRed {
        _grupos.value = api.leer(
            "grupos", "select" to CAMPOS_GRUPO, "archivado" to "eq.false", "order" to "posicion,creado_en",
        ).lista(Grupo::de)
        guardar("grupos", _grupos.value.orEmpty().aJsonArray(Grupo::aJson))
    }

    /** Pendientes de una lista y sus secciones (o las sueltas). */
    suspend fun cargarLista(id: String): Boolean = conRed {
        val ids = idsDeLista(id)
        val donde = if (id == SIN_LISTA) {
            arrayOf("grupo_id" to "is.null", "dueno_id" to "eq.${usuario.value?.id}")
        } else {
            arrayOf("grupo_id" to "in.(${ids.joinToString(",")})")
        }
        val tareas = api.leer(
            "tareas", "select" to CAMPOS_TAREA, "completada" to "eq.false", *donde,
            "order" to "fijada.desc,posicion,creado_en.desc", "limit" to "200",
        ).lista(Tarea::de)
        val listas = conPendientes(tareas) { (it.grupoId ?: SIN_LISTA) in ids }.groupBy { it.grupoId ?: SIN_LISTA }
        _porLista.update { m -> m + ids.associateWith { listas[it].orEmpty() } }
        ids.forEach { guardar("l:$it", listas[it].orEmpty().aJsonArray(Tarea::aJson)) }
    }

    suspend fun cargarBloques(tareaId: String): Boolean = conRed {
        val lista = api.leer(
            "bloques", "select" to CAMPOS_BLOQUE, "tarea_id" to "eq.$tareaId", "order" to "posicion",
        ).lista(Bloque::de)
        val nuevos = _cola.value.filter { it.tipo == Pendiente.Tipo.BLOQUE && it.fecha == tareaId }
            .filter { p -> lista.none { it.id == p.id } }
            .map { Bloque(it.id, "checkbox", it.texto.orEmpty()) }
        fijarBloques(tareaId, (lista + nuevos).map { b ->
            _cola.value.lastOrNull { it.tipo == Pendiente.Tipo.MARCAR && it.id == b.id }
                ?.let { b.copy(marcado = it.valor) } ?: b
        })
    }

    /** Muestra lo guardado de una lista mientras llega lo nuevo. */
    fun abrirLista(id: String) {
        val faltan = idsDeLista(id).filter { it !in _porLista.value }
        val guardadas = faltan.mapNotNull { k -> leerLista("l:$k", Tarea::de)?.let { k to it } }
        if (guardadas.isNotEmpty()) _porLista.update { it + guardadas }
    }

    fun abrirTarea(id: String) {
        if (id !in _bloques.value) leerLista("b:$id", Bloque::de)?.let { b -> _bloques.update { it + (id to b) } }
    }

    fun tarea(id: String): Tarea? =
        _hoy.value?.find { it.id == id } ?: _proximas.value?.find { it.id == id }
            ?: _porLista.value.values.firstNotNullOfOrNull { l -> l.find { it.id == id } } ?: _movidas.value[id]

    private fun idsDeLista(id: String) =
        listOf(id) + _grupos.value.orEmpty().filter { it.padreId == id && it.tipo == "seccion" }.map { it.id }

    fun secciones(id: String, tareas: Map<String, List<Tarea>>): List<Seccion> = idsDeLista(id).mapNotNull { k ->
        tareas[k]?.let { l -> Seccion(_grupos.value?.find { it.id == k }?.nombre?.takeIf { k != id }, l) }
    }.filter { it.tareas.isNotEmpty() }

    // ---------- Escritura ----------

    fun completar(t: Tarea, valor: Boolean) {
        val nueva = t.copy(completada = valor)
        if (valor) recientes[t.id] = nueva else recientes.remove(t.id)
        cambiarTarea(t.id) { nueva }
        if (valor) callar(t.id) else devolverAvisos(t.id)
        encolar(Pendiente(nuevoId(), Pendiente.Tipo.COMPLETAR, t.id, valor), esperaMs)
    }

    /** Desde la notificación de un recordatorio: puede que la tarea no esté cargada. */
    fun completarPorId(id: String) {
        val t = tarea(id)
        if (t != null) return completar(t, true)
        callar(id)
        encolar(Pendiente(nuevoId(), Pendiente.Tipo.COMPLETAR, id), 0)
    }

    private fun callar(tareaId: String) {
        val propios = _recordatorios.value.filter { it.tareaId == tareaId }
        val aplazados = pospuestos.filter { it.tareaId == tareaId }
        if (propios.isEmpty() && aplazados.isEmpty()) return
        callados[tareaId] = propios to aplazados
        pospuestos = pospuestos - aplazados.toSet()
        fijarRecordatorios(_recordatorios.value - propios.toSet())
    }

    private fun devolverAvisos(tareaId: String) {
        val (propios, aplazados) = callados.remove(tareaId) ?: return
        pospuestos = pospuestos + aplazados
        fijarRecordatorios(_recordatorios.value + propios)
    }

    /** Recordatorio nuevo: suena en este reloj aunque no haya conexión. */
    fun recordar(t: Tarea, cuando: Instant) {
        val r = Recordatorio(nuevoId(), t.id, t.titulo, cuando)
        fijarRecordatorios((_recordatorios.value + r).sortedBy { it.cuando })
        encolar(Pendiente(nuevoId(), Pendiente.Tipo.RECORDAR, r.id, fecha = cuando.toString(), tarea = t), 0)
    }

    fun quitarRecordatorio(r: Recordatorio) {
        fijarRecordatorios(_recordatorios.value.filter { it.id != r.id })
        encolar(Pendiente(nuevoId(), Pendiente.Tipo.OLVIDAR, r.id), 0)
    }

    private fun conAvisosPendientes(servidor: List<Recordatorio>): List<Recordatorio> {
        val quitados = _cola.value.filter { it.tipo == Pendiente.Tipo.OLVIDAR }.mapTo(HashSet()) { it.id }
        val nuevos = _cola.value.filter { it.tipo == Pendiente.Tipo.RECORDAR }.mapNotNull { p ->
            val t = p.tarea ?: return@mapNotNull null
            Recordatorio(p.id, t.id, t.titulo, Instant.parse(p.fecha))
        }
        return (servidor + nuevos).distinctBy { it.id }.filter { it.id !in quitados }.sortedBy { it.cuando }
    }

    /** Todo lo que debe sonar en el reloj. */
    fun alarmas(): List<Recordatorio> = _recordatorios.value + pospuestos

    fun posponer(id: String, tareaId: String, titulo: String, minutos: Long) {
        val clave = "p:" + id.removePrefix("p:")
        val aviso = Recordatorio(clave, tareaId, titulo, Instant.now().plusSeconds(minutos * 60))
        pospuestos = pospuestos.filter { it.id != clave } + aviso
        fijarRecordatorios(_recordatorios.value)
    }

    fun completadaSinEnviar(id: String) =
        _cola.value.any { it.tipo == Pendiente.Tipo.COMPLETAR && it.id == id && it.valor } || id in recientes

    /** Un recordatorio acaba de sonar: lo devuelve y deja programada su próxima vez, si la hay. */
    fun sono(id: String): Recordatorio? {
        pospuestos.find { it.id == id }?.let { p ->
            pospuestos = pospuestos - p
            fijarRecordatorios(_recordatorios.value)
            return p
        }
        val r = _recordatorios.value.find { it.id == id } ?: return null
        sonados = (sonados + clave(r)).takeLast(100)
        prefs.edit { putStringSet("sonados", sonados.toSet()) }
        fijarRecordatorios(_recordatorios.value)
        return r
    }

    /** Cambia el día conservando la hora que tuviera; null = sin fecha. */
    fun cambiarFecha(t: Tarea, dia: LocalDate?) {
        val zona = ZoneId.systemDefault()
        val hora = t.fechaLimite?.atZone(zona)?.toLocalTime() ?: LocalTime.of(23, 59)
        val nueva = t.copy(fechaLimite = dia?.atTime(hora)?.atZone(zona)?.toInstant())
        _movidas.update { it + (t.id to nueva) }
        cambiarTarea(t.id) { nueva }
        _hoy.value?.let { l ->
            if (esDeHoy(nueva) && l.none { it.id == t.id }) fijarHoy(l + nueva)
            else fijarHoy(l.filter { it.id != t.id || esDeHoy(nueva) })
        }
        _proximas.value?.let { l ->
            val sin = l.filter { it.id != t.id }
            fijarProximas(if (esProxima(nueva)) sin + nueva else sin)
        }
        encolar(Pendiente(nuevoId(), Pendiente.Tipo.FECHA, t.id, fecha = nueva.fechaLimite?.toString()), 800)
    }

    /** Punto nuevo (casilla) al final de la tarea. */
    fun agregarPunto(tareaId: String, texto: String) {
        val bloque = Bloque(nuevoId(), "checkbox", texto.trim())
        _bloques.value[tareaId]?.let { fijarBloques(tareaId, it + bloque) }
        encolar(Pendiente(bloque.id, Pendiente.Tipo.BLOQUE, bloque.id, fecha = tareaId, texto = bloque.contenido), 0)
    }

    fun marcar(tareaId: String, bloque: Bloque, valor: Boolean) {
        fijarBloques(tareaId, _bloques.value[tareaId].orEmpty().map { if (it.id == bloque.id) it.copy(marcado = valor) else it })
        encolar(Pendiente(nuevoId(), Pendiente.Tipo.MARCAR, bloque.id, valor), 800)
    }

    /** Agrega o quita la tarea de "Mi día" sin tocar su fecha límite. */
    fun ponerEnHoy(t: Tarea, valor: Boolean) {
        _miDia.update { if (valor) it + t.id else it - t.id }
        val lista = _hoy.value.orEmpty()
        if (valor && lista.none { it.id == t.id }) fijarHoy(lista + t)
        if (!valor && !esDeHoy(t)) fijarHoy(lista.filter { it.id != t.id })
        encolar(Pendiente(nuevoId(), Pendiente.Tipo.HOY, t.id, valor, fecha = LocalDate.now().toString()), 800)
    }

    fun crear(titulo: String, dia: LocalDate?, grupoId: String?): Tarea {
        val t = Tarea(
            id = nuevoId(),
            titulo = titulo.trim(),
            // Solo día, sin hora: 23:59, como en la web
            fechaLimite = dia?.atTime(LocalTime.of(23, 59))?.atZone(ZoneId.systemDefault())?.toInstant(),
            grupoId = grupoId,
            posicion = Int.MIN_VALUE,
        )
        if (esDeHoy(t)) fijarHoy(_hoy.value.orEmpty() + t)
        if (esProxima(t)) _proximas.value?.let { fijarProximas(it + t) }
        val clave = grupoId ?: SIN_LISTA
        _porLista.value[clave]?.let { l -> fijarTareas(clave, listOf(t) + l) }
        encolar(Pendiente(nuevoId(), Pendiente.Tipo.CREAR, t.id, tarea = t), 0)
        return t
    }

    private fun encolar(p: Pendiente, espera: Long) {
        val anterior = _cola.value.find {
            it.tipo == p.tipo && it.id == p.id && it.uid != enviandoUid && it.tipo != Pendiente.Tipo.CREAR
        }
        _cola.update { c ->
            when {
                anterior == null -> c + p
                // Marcó y desmarcó antes de enviar: no hay nada que decirle al servidor
                anterior.valor != p.valor -> c - anterior
                else -> c - anterior + p
            }
        }
        guardarCola()
        envio?.cancel()
        envio = alcance.launch {
            delay(espera)
            // Una vez que empieza no se cancela, para no dejar un envío a medias
            alcance.launch { sincronizar() }
        }
    }

    /** Envía la cola ya. Devuelve false si quedó algo por enviar. */
    suspend fun sincronizar(): Boolean = conRed { }

    /** Al salir de la app: se envía lo que falta y las completadas dejan de mostrarse. */
    fun alOcultar() {
        envio?.cancel()
        recientes.clear()
        _movidas.value = emptyMap()
        _proximas.value?.let { l -> fijarProximas(l.filter { !it.completada }) }
        _hoy.value?.let { l -> fijarHoy(l.filter { !it.completada }) }
        _porLista.update { m -> m.mapValues { (_, l) -> l.filter { !it.completada } } }
        if (_cola.value.isNotEmpty()) alcance.launch { sincronizar() }
    }

    private suspend fun enviarCola() {
        while (true) {
            val p = _cola.value.firstOrNull() ?: return
            enviandoUid = p.uid
            try {
                enviarUno(p)
            } catch (e: ErrorServidor) {
                // Rechazo definitivo: se descarta para no bloquear lo demás, y se avisa
                if (e.estado == 429) throw SinRed(e)
                recientes.remove(p.id)
                _movidas.update { it - p.id }
                _aviso.value = e.message
                // Al soltar el turno se vuelve a leer, para mostrar cómo quedó de verdad
                alcance.launch { cargarHoy() }
            } finally {
                enviandoUid = null
            }
            _cola.update { c -> c.filter { it.uid != p.uid } }
            guardarCola()
        }
    }

    private suspend fun enviarUno(p: Pendiente) {
        when (p.tipo) {
            Pendiente.Tipo.COMPLETAR -> exigirCambio(
                api.actualizar(
                    "tareas",
                    JSONObject().put("completada", p.valor).put("actualizado_en", Instant.now().toString()),
                    "id" to "eq.${p.id}",
                ),
            )
            Pendiente.Tipo.MARCAR -> exigirCambio(
                api.actualizar("bloques", JSONObject().put("marcado", p.valor), "id" to "eq.${p.id}", "tipo" to "eq.checkbox"),
            )
            Pendiente.Tipo.HOY -> {
                val uid = usuario.value?.id ?: throw SinSesion()
                if (p.valor) api.insertar(
                    "mi_dia",
                    JSONObject().put("usuario_id", uid).put("tarea_id", p.id).put("fecha", p.fecha),
                    conflicto = "usuario_id,tarea_id", preferencia = "resolution=merge-duplicates",
                ) else api.borrar("mi_dia", "usuario_id" to "eq.$uid", "tarea_id" to "eq.${p.id}")
            }
            Pendiente.Tipo.CREAR -> crearEnServidor(p.tarea ?: return)
            Pendiente.Tipo.FECHA -> exigirCambio(
                api.actualizar(
                    "tareas",
                    JSONObject().put("fecha_limite", p.fecha ?: JSONObject.NULL)
                        .put("actualizado_en", Instant.now().toString()),
                    "id" to "eq.${p.id}",
                ),
            )
            Pendiente.Tipo.BLOQUE -> agregarEnServidor(p)
            Pendiente.Tipo.RECORDAR -> try {
                api.insertar(
                    "recordatorios",
                    JSONObject().put("id", p.id).put("tarea_id", p.tarea?.id ?: return)
                        .put("usuario_id", usuario.value?.id ?: throw SinSesion())
                        .put("cuando", p.fecha).put("pantalla_completa", true),
                )
            } catch (e: ErrorServidor) {
                if (e.codigo != "23505") throw e
            }
            Pendiente.Tipo.OLVIDAR -> api.borrar("recordatorios", "id" to "eq.${p.id}")
        }
    }

    private suspend fun crearEnServidor(t: Tarea) {
        val uid = usuario.value?.id ?: throw SinSesion()
        // Al principio de la lista, como crear_tarea en packages/core
        val donde = if (t.grupoId != null) arrayOf("grupo_id" to "eq.${t.grupoId}")
        else arrayOf("grupo_id" to "is.null", "dueno_id" to "eq.$uid")
        val primera = api.leer("tareas", "select" to "posicion", *donde, "order" to "posicion", "limit" to "1")
        val posicion = if (primera.length() > 0) primera.getJSONObject(0).getInt("posicion") - 1 else 0
        try {
            api.insertar(
                "tareas",
                JSONObject().put("id", t.id).put("dueno_id", uid).put("titulo", t.titulo)
                    .put("grupo_id", t.grupoId ?: JSONObject.NULL)
                    .put("fecha_limite", t.fechaLimite?.toString() ?: JSONObject.NULL)
                    .put("posicion", posicion),
            )
        } catch (e: ErrorServidor) {
            // Ya se había creado en un intento anterior cuya respuesta no llegó
            if (e.codigo != "23505") throw e
        }
    }

    private suspend fun agregarEnServidor(p: Pendiente) {
        val tarea = p.fecha ?: return
        val ultimo = api.leer("bloques", "select" to "posicion", "tarea_id" to "eq.$tarea", "order" to "posicion.desc", "limit" to "1")
        val posicion = if (ultimo.length() > 0) ultimo.getJSONObject(0).getInt("posicion") + 1 else 0
        try {
            api.insertar(
                "bloques",
                JSONObject().put("id", p.id).put("tarea_id", tarea).put("tipo", "checkbox")
                    .put("contenido", p.texto.orEmpty()).put("posicion", posicion),
            )
        } catch (e: ErrorServidor) {
            if (e.codigo != "23505") throw e
        }
    }

    private fun exigirCambio(filas: Int) {
        if (filas == 0) throw ErrorServidor(404, null, "Esa tarea ya no existe o no puedes editarla.")
    }

    // ---------- Interno ----------

    /** Primero envía la cola y después corre [leer]. Sin conexión se queda con lo guardado. */
    private suspend fun conRed(leer: suspend () -> Unit): Boolean = turno.withLock {
        if (usuario.value == null) return false
        _cargando.value = true
        try {
            enviarCola()
            leer()
            _sinRed.value = false
            true
        } catch (_: SinRed) {
            _sinRed.value = true
            false
        } catch (_: SinSesion) {
            borrarDatos()
            false
        } catch (e: ErrorServidor) {
            _aviso.value = e.message
            false
        } finally {
            _cargando.value = false
        }
    }

    /** Aplica lo que falta enviar sobre lo que trajo el servidor. */
    private fun conPendientes(tareas: List<Tarea>, incluye: (Tarea) -> Boolean): List<Tarea> {
        val estados = _cola.value.filter { it.tipo == Pendiente.Tipo.COMPLETAR }.associate { it.id to it.valor }
        val creadas = _cola.value.filter { it.tipo == Pendiente.Tipo.CREAR }.mapNotNull { it.tarea }
        val fechas = _cola.value.filter { it.tipo == Pendiente.Tipo.FECHA }.associate { it.id to it.fecha }
        // Las movidas sin enviar entran aunque la respuesta del servidor aún no las traiga
        val locales = _movidas.value.values.filter { it.id in fechas }
        val base = (creadas + tareas + locales).distinctBy { it.id }
            .map { t -> if (t.id in fechas) t.copy(fechaLimite = fechas[t.id]?.let(Instant::parse)) else t }
            // Una creada o movida sin conexión solo entra donde le toca
            .filter { t -> (creadas.none { it.id == t.id } && t.id !in fechas) || incluye(t) }
            .map { t -> estados[t.id]?.let { t.copy(completada = it) } ?: t }
        val ids = base.mapTo(HashSet()) { it.id }
        return base + recientes.values.filter { it.id !in ids && incluye(it) }
    }

    /** Vence hoy o antes: está en Hoy por su fecha, no por "Mi día". */
    fun venceHoy(t: Tarea) = t.fechaLimite?.isBefore(inicioDe(LocalDate.now().plusDays(1))) == true

    private fun esDeHoy(t: Tarea) = t.id in _miDia.value || venceHoy(t)

    private fun esProxima(t: Tarea): Boolean {
        val manana = LocalDate.now().plusDays(1)
        val f = t.fechaLimite ?: return false
        return f >= inicioDe(manana) && f < inicioDe(manana.plusDays(7))
    }

    private fun fijarProximas(l: List<Tarea>) {
        val orden = l.sortedBy { it.fechaLimite }
        _proximas.value = orden
        guardar("proximas", orden.aJsonArray(Tarea::aJson))
    }

    private fun clave(r: Recordatorio) = "${r.id}@${r.cuando.toEpochMilli()}"

    private fun fijarRecordatorios(l: List<Recordatorio>) {
        // Los que ya sonaron pasan a su próxima vez (o se van), aunque el servidor traiga la hora vieja
        val vigentes = l.mapNotNull { if (clave(it) in sonados) it.despuesDeSonar(Instant.now()) else it }
        _recordatorios.value = vigentes
        guardar("recordatorios", vigentes.aJsonArray(Recordatorio::aJson))
        guardar("pospuestos", pospuestos.aJsonArray(Recordatorio::aJson))
        alCambiarRecordatorios(alarmas())
    }

    private fun cambiarTarea(id: String, cambio: (Tarea) -> Tarea) {
        val aplicar = { l: List<Tarea> -> l.map { if (it.id == id) cambio(it) else it } }
        _hoy.value?.let { fijarHoy(aplicar(it)) }
        _porLista.value.forEach { (k, l) -> if (l.any { it.id == id }) fijarTareas(k, aplicar(l)) }
        _proximas.value?.let { l -> if (l.any { it.id == id }) fijarProximas(aplicar(l)) }
        _movidas.value[id]?.let { t -> _movidas.update { it + (id to cambio(t)) } }
    }

    /** Pendientes por fecha (las sin fecha al final) y abajo las recién completadas. */
    private fun fijarHoy(l: List<Tarea>) {
        val orden = l.sortedWith(compareBy({ it.completada }, { it.fechaLimite ?: Instant.MAX }))
        _hoy.value = orden
        guardar("hoy", orden.aJsonArray(Tarea::aJson))
        prefs.edit { putStringSet("mi_dia", _miDia.value) }
        alCambiarHoy()
    }

    private fun fijarTareas(clave: String, l: List<Tarea>) {
        _porLista.update { it + (clave to l) }
        guardar("l:$clave", l.aJsonArray(Tarea::aJson))
    }

    private fun fijarBloques(tareaId: String, l: List<Bloque>) {
        _bloques.update { it + (tareaId to l) }
        guardar("b:$tareaId", l.aJsonArray(Bloque::aJson))
    }

    private fun guardarCola() = guardar("cola", _cola.value.aJsonArray(Pendiente::aJson))

    private fun guardar(clave: String, valor: JSONArray) = prefs.edit { putString(clave, valor.toString()) }

    private fun <T> leerLista(clave: String, de: (JSONObject) -> T): List<T>? =
        prefs.getString(clave, null)?.let { s -> runCatching { JSONArray(s).lista(de) }.getOrNull() }

    private fun nuevoId() = UUID.randomUUID().toString()

    private fun inicioDe(dia: LocalDate): Instant = dia.atStartOfDay(ZoneId.systemDefault()).toInstant()
}
