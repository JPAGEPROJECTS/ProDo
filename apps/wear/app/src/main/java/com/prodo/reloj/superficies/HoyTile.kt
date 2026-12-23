package com.prodo.reloj.superficies

import android.content.Context
import androidx.concurrent.futures.CallbackToFutureAdapter
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.DeviceParametersBuilders.DeviceParameters
import androidx.wear.protolayout.DimensionBuilders.expand
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.ModifiersBuilders.Clickable
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders.Timeline
import androidx.wear.protolayout.material3.ColorScheme
import androidx.wear.protolayout.material3.Typography
import androidx.wear.protolayout.material3.materialScope
import androidx.wear.protolayout.material3.primaryLayout
import androidx.wear.protolayout.material3.text
import androidx.wear.protolayout.material3.textEdgeButton
import androidx.wear.protolayout.types.argb
import androidx.wear.protolayout.types.layoutString
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders.Tile
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.ListenableFuture
import com.prodo.reloj.MainActivity
import com.prodo.reloj.datos.Tarea
import com.prodo.reloj.repo

/** Tile "Hoy": cuántas quedan, las próximas dos y un botón para crear. Lee lo guardado, sin red. */
class HoyTile : TileService() {
    override fun onTileRequest(peticion: RequestBuilders.TileRequest): ListenableFuture<Tile> = listo(
        Tile.Builder()
            .setResourcesVersion("1")
            .setTileTimeline(
                Timeline.fromLayoutElement(
                    tileHoy(this, peticion.deviceConfiguration, repo.hoy.value.orEmpty().filter { !it.completada }, repo.usuario.value != null),
                ),
            ).build(),
    )

    @Deprecated("El tile no usa imágenes, pero el sistema todavía las pide")
    override fun onTileResourcesRequest(p: RequestBuilders.ResourcesRequest): ListenableFuture<ResourceBuilders.Resources> =
        listo(ResourceBuilders.Resources.Builder().setVersion("1").build())

    private fun <T : Any> listo(valor: T): ListenableFuture<T> =
        CallbackToFutureAdapter.getFuture { it.set(valor); "tile" }
}

private val lima = 0xFFD4F25A.toInt().argb
private val tinta = 0xFF0B0B0D.toInt().argb

fun tileHoy(ctx: Context, equipo: DeviceParameters, tareas: List<Tarea>, conSesion: Boolean): LayoutElement =
    materialScope(
        ctx, equipo, allowDynamicTheme = false,
        defaultColorScheme = ColorScheme(primary = lima, onPrimary = tinta, primaryDim = lima),
    ) {
        primaryLayout(
            titleSlot = { text("Hoy".layoutString) },
            mainSlot = {
                LayoutElementBuilders.Column.Builder().setWidth(expand()).apply {
                    if (!conSesion) {
                        addContent(text("Abre ProDo para iniciar sesión".layoutString, typography = Typography.BODY_MEDIUM, maxLines = 3))
                    } else {
                        addContent(text("${tareas.size}".layoutString, typography = Typography.NUMERAL_MEDIUM, color = lima))
                        if (tareas.isEmpty()) addContent(text("Todo listo".layoutString, typography = Typography.BODY_MEDIUM))
                        tareas.take(2).forEach {
                            addContent(text(it.titulo.layoutString, typography = Typography.BODY_MEDIUM, maxLines = 1))
                        }
                    }
                }.build()
            },
            onClick = abrir(ctx, "abrir", nueva = false),
            bottomSlot = {
                textEdgeButton(onClick = abrir(ctx, "nueva", nueva = conSesion)) {
                    text((if (conSesion) "Nueva" else "Entrar").layoutString)
                }
            },
        )
    }

private fun abrir(ctx: Context, id: String, nueva: Boolean) = Clickable.Builder().setId(id).setOnClick(
    ActionBuilders.LaunchAction.Builder().setAndroidActivity(
        ActionBuilders.AndroidActivity.Builder()
            .setPackageName(ctx.packageName).setClassName(MainActivity::class.java.name)
            .addKeyToExtraMapping(MainActivity.NUEVA, ActionBuilders.booleanExtra(nueva))
            .build(),
    ).build(),
).build()
