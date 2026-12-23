package com.prodo.reloj.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.navigation.SwipeDismissableNavHost
import androidx.wear.compose.navigation.composable
import androidx.wear.compose.navigation.rememberSwipeDismissableNavController
import com.prodo.reloj.datos.Actualizador
import com.prodo.reloj.datos.Repositorio

@Composable
fun AppReloj(repo: Repositorio, pedirNueva: Boolean = false, actualizador: Actualizador? = null, nuevaAtendida: () -> Unit = {}) = TemaReloj {
    val usuario by repo.usuario.collectAsStateWithLifecycle()
    AppScaffold {
        if (usuario == null) {
            Entrar(repo)
            return@AppScaffold
        }
        val nav = rememberSwipeDismissableNavController()
        // Los ids son uuid: van en la ruta tal cual
        SwipeDismissableNavHost(nav, startDestination = "hoy") {
            composable("hoy") {
                Hoy(
                    repo, { nav.navigate("tarea/$it") }, { nav.navigate("nueva/hoy") }, { nav.navigate("listas") },
                    { nav.navigate("cuenta") }, actualizador, { nav.navigate("proximas") },
                )
            }
            composable("proximas") { Proximas(repo) { nav.navigate("tarea/$it") } }
            composable("listas") { Listas(repo) { nav.navigate("lista/$it") } }
            composable("lista/{id}") {
                val id = it.arguments?.getString("id") ?: return@composable
                Lista(repo, id, { t -> nav.navigate("tarea/$t") }, { nav.navigate("nueva/$id") })
            }
            composable("tarea/{id}") {
                val id = it.arguments?.getString("id") ?: return@composable
                DetalleTarea(repo, id) { nav.navigate("recordar/$id") }
            }
            composable("recordar/{id}") {
                Recordar(repo, it.arguments?.getString("id") ?: return@composable) { nav.popBackStack() }
            }
            composable("nueva/{destino}") {
                Nueva(repo, it.arguments?.getString("destino") ?: "hoy") { nav.popBackStack() }
            }
            composable("cuenta") { Cuenta(repo, actualizador) }
        }
        LaunchedEffect(pedirNueva) {
            if (pedirNueva) {
                nav.popBackStack("hoy", inclusive = false)
                nav.navigate("nueva/hoy")
                nuevaAtendida()
            }
        }
    }
}
