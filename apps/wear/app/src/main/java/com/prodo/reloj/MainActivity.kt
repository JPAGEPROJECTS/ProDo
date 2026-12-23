package com.prodo.reloj

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import com.prodo.reloj.ui.AppReloj

class MainActivity : ComponentActivity() {
    /** El tile pidió crear una tarea; se atiende una sola vez. */
    private val pedirNueva = mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) pedirNueva.value = intent.getBooleanExtra(NUEVA, false)
        SincronizarWorker.programar(this)
        setContent {
            val usuario by repo.usuario.collectAsState()
            val permiso = rememberLauncherForActivityResult(RequestPermission()) {}
            // Sin este permiso no se ven los recordatorios; se pide al tener sesión
            LaunchedEffect(usuario) {
                if (usuario != null && Build.VERSION.SDK_INT >= 33) permiso.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
            AppReloj(repo, pedirNueva.value, (application as ProDoReloj).actualizador) { pedirNueva.value = false }
        }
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
