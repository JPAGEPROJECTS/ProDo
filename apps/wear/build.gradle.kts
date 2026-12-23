plugins {
    // Misma versión que apps/web/android
    id("com.android.application") version "9.4.1" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.4.21" apply false
}

buildscript {
    dependencies {
        // AGP 9 ya trae Kotlin; se sube a la misma versión que el compilador de Compose
        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:2.4.21")
    }
}
