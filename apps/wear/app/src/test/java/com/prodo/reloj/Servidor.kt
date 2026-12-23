package com.prodo.reloj

import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.CopyOnWriteArrayList

/** Imita lo justo de Supabase (Auth + PostgREST) para probar el reloj sin red. */
class Servidor {
    val web = MockWebServer()
    val escrituras = CopyOnWriteArrayList<String>()
    @Volatile var caido = false
    @Volatile var portal = false
    @Volatile var soloLectura = false
    @Volatile var yaExiste = false
    @Volatile var tokenValido = "t1"
    @Volatile var renovaciones = 0
    @Volatile var renovarFalla = false
    @Volatile var porFecha = JSONArray()
    @Volatile var miDia = JSONArray()
    @Volatile var grupos = JSONArray()
    @Volatile var deLista = JSONArray()
    @Volatile var bloques = JSONArray()
    @Volatile var recordatorios = JSONArray()
    /** versionCode publicado en /descargas; null = no hay archivo. */
    @Volatile var version: Long? = null
    val url get() = web.url("/").toString().trimEnd('/')

    init {
        web.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = responder(request)
        }
    }

    private fun json(cuerpo: Any, estado: Int = 200) = MockResponse().setResponseCode(estado).setBody(cuerpo.toString())

    private fun responder(r: RecordedRequest): MockResponse {
        if (caido) return MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST)
        if (portal) return MockResponse().setBody("<html>Acepta los términos del Wi-Fi</html>")
        val ruta = r.requestUrl!!
        val cuerpo = r.body.readUtf8()
        if (ruta.encodedPath == "/descargas/version-reloj.json") {
            return version?.let { json("""{"version":$it}""") } ?: json("", 404)
        }
        if (ruta.encodedPath == "/descargas/ProDo-reloj.apk") return MockResponse().setBody("apk")
        if (ruta.encodedPath == "/auth/v1/token") {
            if (ruta.queryParameter("grant_type") == "refresh_token") {
                renovaciones++
                if (renovarFalla) return json("""{"error_code":"refresh_token_not_found","msg":"x"}""", 400)
                tokenValido = "t2"
            } else if (JSONObject(cuerpo).getString("password") != "buena") {
                return json("""{"error_code":"invalid_credentials","msg":"Invalid login credentials"}""", 400)
            }
            return json("""{"access_token":"$tokenValido","refresh_token":"r","expires_in":3600,"user":{"id":"yo","email":"ana@ejemplo.com"}}""")
        }
        // Sin sesión: traduce el nombre de usuario a correo solo con la contraseña correcta
        if (ruta.encodedPath == "/rest/v1/rpc/correo_para_entrar") {
            val c = JSONObject(cuerpo)
            val bien = c.getString("p_usuario") == "ana" && c.getString("p_contrasena") == "buena"
            return json(if (bien) "\"ana@ejemplo.com\"" else "null")
        }
        if (r.getHeader("Authorization") != "Bearer $tokenValido") return json("""{"message":"JWT expired"}""", 401)
        val esquema = if (r.method == "GET") r.getHeader("Accept-Profile") else r.getHeader("Content-Profile")
        if (esquema != "prodo") return json("""{"message":"esquema equivocado"}""", 400)
        val tabla = ruta.pathSegments.last()
        if (r.method != "GET") {
            if (tabla != "perfiles") escrituras += "${r.method} $tabla ${ruta.query} $cuerpo"
            return when {
                r.method == "PATCH" -> json(if (soloLectura) "[]" else """[{"id":"x"}]""")
                yaExiste && tabla == "tareas" -> json("""{"code":"23505","message":"duplicate key"}""", 409)
                else -> MockResponse().setResponseCode(201)
            }
        }
        return json(
            when (tabla) {
                "tareas" -> when {
                    ruta.queryParameter("fecha_limite") != null -> porFecha
                    ruta.queryParameter("select") == "posicion" -> """[{"posicion":-4}]"""
                    else -> deLista
                }
                "mi_dia" -> miDia
                "grupos" -> grupos
                "bloques" -> bloques
                "recordatorios" -> recordatorios
                else -> "[]"
            },
        )
    }

    companion object {
        fun tarea(id: String, titulo: String, dias: Long? = null, hora: Int = 23, min: Int = 59, color: String = "ninguno", grupo: String? = null) =
            JSONObject().put("id", id).put("titulo", titulo).put("color", color).put("completada", false)
                // PostgREST responde con +00:00, no con Z
                .put("fecha_limite", dias?.let { LocalDate.now().plusDays(it).atTime(hora, min).atZone(ZoneId.systemDefault()).toInstant().toString().replace("Z", "+00:00") } ?: JSONObject.NULL)
                .put("grupo_id", grupo ?: JSONObject.NULL).put("fijada", false).put("repetir", JSONObject.NULL).put("posicion", 0).put("dueno_id", "yo")

        fun grupo(id: String, nombre: String, tipo: String = "lista", padre: String? = null, color: String = "ninguno") =
            JSONObject().put("id", id).put("nombre", nombre).put("tipo", tipo).put("padre_id", padre ?: JSONObject.NULL).put("color", color).put("posicion", 0)

        fun bloque(id: String, tipo: String, texto: String, marcado: Boolean = false, nivel: Int = 0) =
            JSONObject().put("id", id).put("tipo", tipo).put("contenido", texto).put("marcado", marcado).put("nivel", nivel)
    }
}
