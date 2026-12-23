package com.prodo.reloj.datos

import android.content.SharedPreferences
import androidx.core.content.edit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

/** El servidor rechazó la petición. [mensaje] ya está en español y se puede mostrar. */
class ErrorServidor(val estado: Int, val codigo: String?, mensaje: String) : Exception(mensaje)

/** No se pudo llegar al servidor (o falló por dentro): vale la pena reintentar. */
class SinRed(causa: Throwable? = null) : IOException("Sin conexión", causa)

/** Ya no hay sesión válida: hay que volver a entrar. */
class SinSesion : Exception("Vuelve a iniciar sesión")

data class Usuario(val id: String, val correo: String)

/**
 * Cliente mínimo de Supabase: Auth con contraseña y PostgREST en el esquema `prodo`.
 * Usa siempre el JWT del usuario; toda la seguridad está en RLS.
 */
class Api(
    private val url: String,
    private val clave: String,
    private val prefs: SharedPreferences,
) {
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .callTimeout(30, TimeUnit.SECONDS)
        .build()
    private val renovando = Mutex()

    private val _usuario = MutableStateFlow(
        prefs.getString("uid", null)?.let { Usuario(it, prefs.getString("correo", "").orEmpty()) },
    )
    val usuario: StateFlow<Usuario?> = _usuario

    val configurado get() = url.isNotBlank() && clave.isNotBlank()

    // ---------- Sesión ----------

    /** [identificador] es el correo o el nombre de usuario. */
    suspend fun entrar(identificador: String, contrasena: String) {
        val correo = if (identificador.indexOf('@') > 0) identificador else correoDe(identificador, contrasena)
        val r = auth("password", JSONObject().put("email", correo).put("password", contrasena))
        guardarSesion(r)
        // Primera vez en ProDo: crea su fila en perfiles (igual que asegurarPerfil en packages/core)
        val u = r.getJSONObject("user")
        val meta = u.optJSONObject("user_metadata")
        val nombre = meta?.optString("full_name").orEmpty()
            .ifBlank { meta?.optString("name").orEmpty() }
            .ifBlank { correo.substringBefore("@") }
        try {
            insertar(
                "perfiles",
                JSONObject().put("id", u.getString("id")).put("correo", correo.lowercase()).put("nombre", nombre),
                conflicto = "id",
                preferencia = "resolution=ignore-duplicates",
            )
        } catch (_: Exception) {
            // Casi siempre el perfil ya existe; no se bloquea la entrada
        }
    }

    /** La base entrega el correo de un usuario solo si la contraseña es correcta. */
    private suspend fun correoDe(usuario: String, contrasena: String): String {
        val cuerpo = JSONObject().put("p_usuario", usuario).put("p_contrasena", contrasena)
        val r = enviar(
            Request.Builder().url("$url/rest/v1/rpc/correo_para_entrar")
                .header("Content-Profile", ESQUEMA)
                .post(cuerpo.toString().toRequestBody(JSON)),
        ).trim()
        if (r == "null") throw ErrorServidor(400, "invalid_credentials", "Usuario o contraseña incorrectos.")
        return interpretar { JSONArray("[$r]").getString(0) }
    }

    suspend fun salir() {
        val token = prefs.getString("acceso", null)
        olvidarSesion()
        if (token != null) try {
            // Solo cierra la sesión del reloj; la del teléfono y la web siguen abiertas
            enviar(
                Request.Builder().url("$url/auth/v1/logout?scope=local")
                    .header("Authorization", "Bearer $token").post("".toRequestBody()),
            )
        } catch (_: Exception) {
        }
    }

    private fun olvidarSesion() {
        prefs.edit { clear() }
        _usuario.value = null
    }

    private fun guardarSesion(r: JSONObject) {
        val u = r.getJSONObject("user")
        val usuario = Usuario(u.getString("id"), u.optString("email"))
        prefs.edit(commit = true) {
            putString("acceso", r.getString("access_token"))
            putString("renovar", r.getString("refresh_token"))
            putLong("vence", System.currentTimeMillis() + r.getLong("expires_in") * 1000)
            putString("uid", usuario.id)
            putString("correo", usuario.correo)
        }
        _usuario.value = usuario
    }

    private suspend fun auth(tipo: String, cuerpo: JSONObject): JSONObject {
        val r = enviar(
            Request.Builder().url("$url/auth/v1/token?grant_type=$tipo")
                .post(cuerpo.toString().toRequestBody(JSON)),
        )
        return interpretar { JSONObject(r) }
    }

    /** Un 200 que no es JSON es una red con portal de acceso (hotel, universidad): no hay internet de verdad. */
    private inline fun <T> interpretar(leer: () -> T): T = try {
        leer()
    } catch (e: JSONException) {
        throw SinRed(e)
    }

    /** Token vigente. Se renueva de a uno: el token de renovación sirve una sola vez. */
    private suspend fun token(rechazado: String? = null): String = renovando.withLock {
        val actual = prefs.getString("acceso", null) ?: throw SinSesion()
        val vigente = prefs.getLong("vence", 0) > System.currentTimeMillis() + 60_000
        if (vigente && actual != rechazado) return actual
        val renovar = prefs.getString("renovar", null) ?: throw SinSesion()
        try {
            guardarSesion(auth("refresh_token", JSONObject().put("refresh_token", renovar)))
        } catch (e: ErrorServidor) {
            if (e.estado == 429) throw SinRed(e)
            olvidarSesion()
            throw SinSesion()
        }
        prefs.getString("acceso", null) ?: throw SinSesion()
    }

    // ---------- PostgREST ----------

    suspend fun leer(tabla: String, vararg filtros: Pair<String, String>): JSONArray {
        val r = rest(tabla, filtros.toList()) { get().header("Accept-Profile", ESQUEMA) }
        return interpretar { JSONArray(r) }
    }

    suspend fun insertar(
        tabla: String,
        fila: JSONObject,
        conflicto: String? = null,
        preferencia: String = "return=minimal",
    ) {
        rest(tabla, listOfNotNull(conflicto?.let { "on_conflict" to it })) {
            post(fila.toString().toRequestBody(JSON))
                .header("Content-Profile", ESQUEMA).header("Prefer", preferencia)
        }
    }

    /** Devuelve cuántas filas cambió: 0 = no existe o RLS no deja editarla. */
    suspend fun actualizar(tabla: String, cambios: JSONObject, vararg filtros: Pair<String, String>): Int {
        val r = rest(tabla, filtros.toList() + ("select" to "id")) {
            patch(cambios.toString().toRequestBody(JSON))
                .header("Content-Profile", ESQUEMA).header("Prefer", "return=representation")
        }
        return interpretar { JSONArray(r).length() }
    }

    suspend fun borrar(tabla: String, vararg filtros: Pair<String, String>) {
        require(filtros.isNotEmpty()) { "Borrar sin filtros no está permitido" }
        rest(tabla, filtros.toList()) { delete().header("Content-Profile", ESQUEMA) }
    }

    private suspend fun rest(
        tabla: String,
        filtros: List<Pair<String, String>>,
        armar: Request.Builder.() -> Request.Builder,
    ): String {
        val destino = "$url/rest/v1/$tabla".toHttpUrl().newBuilder()
            .apply { filtros.forEach { (k, v) -> addQueryParameter(k, v) } }.build()
        val peticion = { t: String ->
            Request.Builder().url(destino).armar().header("Authorization", "Bearer $t")
        }
        val t = token()
        return try {
            enviar(peticion(t))
        } catch (e: ErrorServidor) {
            // El token venció antes de lo esperado (por ejemplo, el reloj tiene mal la hora)
            if (e.estado != 401) throw e
            enviar(peticion(token(rechazado = t)))
        }
    }

    private suspend fun enviar(b: Request.Builder): String = withContext(Dispatchers.IO) {
        val (estado, cuerpo) = try {
            http.newCall(b.header("apikey", clave).build()).execute().use { it.code to it.body?.string().orEmpty() }
        } catch (e: IOException) {
            throw SinRed(e)
        }
        if (estado in 200..299) return@withContext cuerpo
        if (estado >= 500 || estado == 408) throw SinRed()
        val o = runCatching { JSONObject(cuerpo) }.getOrNull()
        val codigo = o?.optString("error_code")?.ifBlank { null } ?: o?.optString("code")?.ifBlank { null }
        val texto = listOf("msg", "message", "error_description").firstNotNullOfOrNull { k ->
            o?.optString(k)?.ifBlank { null }
        }
        throw ErrorServidor(estado, codigo, traducir(estado, codigo, texto))
    }

    private fun traducir(estado: Int, codigo: String?, texto: String?): String {
        val m = texto.orEmpty().lowercase()
        return when {
            codigo == "invalid_credentials" || "invalid login credentials" in m -> "Correo o contraseña incorrectos."
            "email not confirmed" in m -> "Tu correo aún no está confirmado."
            estado == 429 -> "Demasiados intentos. Espera un momento."
            codigo == "42501" || "row-level security" in m -> "No tienes permiso para hacer eso."
            else -> texto ?: "Error $estado del servidor."
        }
    }

    private companion object {
        const val ESQUEMA = "prodo"
        val JSON = "application/json".toMediaType()
    }
}
