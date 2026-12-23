package com.prodo.reloj

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.mutableStateOf
import com.prodo.reloj.ui.AppReloj

class MainActivity : ComponentActivity() {
    /** El tile pidió crear una tarea; se atiende una sola vez. */
    private val pedirNueva = mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) pedirNueva.value = intent.getBooleanExtra(NUEVA, false)
        SincronizarWorker.programar(this)
        setContent { AppReloj(repo, pedirNueva.value, (application as ProDoReloj).actualizador) { pedirNueva.value = false } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.getBooleanExtra(NUEVA, false)) pedirNueva.value = true
    }

    override fun onStop() {
        super.onStop()
        val quedan = repo.cola.value.isNotEmpty()
        repo.alOcultar()
        if (quedan) SincronizarWorker.enviarPendientes(this)
    }

    companion object {
        const val NUEVA = "nueva"
    }
}
