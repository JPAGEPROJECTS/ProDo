package com.prodo.reloj

import android.app.NotificationManager
import android.content.Intent
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import com.prodo.reloj.ui.PantallaAlarma

/** El recordatorio a pantalla completa: sale sobre la esfera y enciende la pantalla. */
class AlarmaActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setShowWhenLocked(true)
        setTurnScreenOn(true)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        mostrar()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        mostrar()
    }

    private fun mostrar() {
        val datos = intent
        fun responder(accion: String) {
            // Los dos botones hacen lo mismo que los de la notificación
            sendBroadcast(Intent(datos).setClass(this, AvisoRecordatorio::class.java).setAction(accion))
            finish()
        }
        setContent {
            PantallaAlarma(
                datos.getStringExtra("titulo").orEmpty(),
                hecho = { responder(HECHO) },
                posponer = { responder(POSPONER) },
                cerrar = {
                    getSystemService(NotificationManager::class.java).cancel(datos.getStringExtra("id").hashCode())
                    finish()
                },
            )
        }
    }
}
