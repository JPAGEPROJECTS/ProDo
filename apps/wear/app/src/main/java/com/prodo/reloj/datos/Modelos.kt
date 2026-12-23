package com.prodo.reloj.datos

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.OffsetDateTime

/** Columnas de prodo.tareas que usa el reloj. */
const val CAMPOS_TAREA =
    "id,titulo,color,completada,fecha_limite,grupo_id,fijada,repetir,posicion,dueno_id"
const val CAMPOS_GRUPO = "id,padre_id,tipo,nombre,color,archivado,posicion"
const val CAMPOS_BLOQUE = "id,tipo,contenido,marcado,nivel,posicion"

/** Clave de las tareas propias sin lista (los ids de lista son uuid, no chocan). */
const val SIN_LISTA = "sin-lista"

data class Tarea(
    val id: String,
    val titulo: String,
    val color: String = "ninguno",
    val completada: Boolean = false,
    val fechaLimite: Instant? = null,
    val grupoId: String? = null,
    val fijada: Boolean = false,
    val repetir: String? = null,
    val posicion: Int = 0,
) {
    fun aJson() = JSONObject()
        .put("id", id).put("titulo", titulo).put("color", color).put("completada", completada)
        .put("fecha_limite", fechaLimite?.toString() ?: JSONObject.NULL)
        .put("grupo_id", grupoId ?: JSONObject.NULL)
        .put("fijada", fijada).put("repetir", repetir ?: JSONObject.NULL).put("posicion", posicion)

    companion object {
        fun de(o: JSONObject) = Tarea(
            id = o.getString("id"),
            titulo = o.getString("titulo"),
            color = o.optString("color", "ninguno"),
            completada = o.optBoolean("completada"),
            fechaLimite = o.textoONulo("fecha_limite")?.let { OffsetDateTime.parse(it).toInstant() },
            grupoId = o.textoONulo("grupo_id"),
            fijada = o.optBoolean("fijada"),
            repetir = o.textoONulo("repetir"),
            posicion = o.optInt("posicion"),
        )
    }
}

/** Fila de prodo.grupos. tipo: lista (tiene tareas), espacio (grupo de listas) o seccion (dentro de una lista). */
data class Grupo(
    val id: String,
    val padreId: String?,
    val tipo: String,
    val nombre: String,
    val color: String = "ninguno",
    val posicion: Int = 0,
) {
    fun aJson() = JSONObject()
        .put("id", id).put("padre_id", padreId ?: JSONObject.NULL).put("tipo", tipo)
        .put("nombre", nombre).put("color", color).put("posicion", posicion)

    companion object {
        fun de(o: JSONObject) = Grupo(
            o.getString("id"), o.textoONulo("padre_id"), o.getString("tipo"), o.getString("nombre"),
            o.optString("color", "ninguno"), o.optInt("posicion"),
        )
    }
}

data class Bloque(
    val id: String,
    val tipo: String,
    val contenido: String,
    val marcado: Boolean = false,
    val nivel: Int = 0,
) {
    fun aJson() = JSONObject()
        .put("id", id).put("tipo", tipo).put("contenido", contenido)
        .put("marcado", marcado).put("nivel", nivel)

    companion object {
        fun de(o: JSONObject) = Bloque(
            o.getString("id"), o.getString("tipo"), o.optString("contenido"),
            o.optBoolean("marcado"), o.optInt("nivel"),
        )
    }
}

/** Escritura que falta enviar al servidor. Se guarda en el reloj hasta que haya conexión. */
data class Pendiente(
    val uid: String,
    val tipo: Tipo,
    /** id de la tarea o del bloque */
    val id: String,
    val valor: Boolean = true,
    /** HOY: día AAAA-MM-DD. FECHA: nueva fecha límite (null = sin fecha). BLOQUE: id de la tarea. RECORDAR: cuándo suena */
    val fecha: String? = null,
    /** CREAR: la tarea completa */
    val tarea: Tarea? = null,
    /** BLOQUE: contenido del punto nuevo */
    val texto: String? = null,
) {
    enum class Tipo { COMPLETAR, MARCAR, HOY, CREAR, FECHA, BLOQUE, RECORDAR, OLVIDAR }

    fun aJson() = JSONObject()
        .put("uid", uid).put("tipo", tipo.name).put("id", id).put("valor", valor)
        .put("fecha", fecha ?: JSONObject.NULL).put("tarea", tarea?.aJson() ?: JSONObject.NULL)
        .put("texto", texto ?: JSONObject.NULL)

    companion object {
        fun de(o: JSONObject) = Pendiente(
            o.getString("uid"), Tipo.valueOf(o.getString("tipo")), o.getString("id"),
            o.getBoolean("valor"), o.textoONulo("fecha"), o.optJSONObject("tarea")?.let(Tarea::de),
            o.textoONulo("texto"),
        )
    }
}

fun JSONObject.textoONulo(clave: String): String? = if (isNull(clave)) null else getString(clave)

fun <T> JSONArray.lista(de: (JSONObject) -> T): List<T> = List(length()) { de(getJSONObject(it)) }

fun <T> List<T>.aJsonArray(a: (T) -> JSONObject) = JSONArray().also { j -> forEach { j.put(a(it)) } }
