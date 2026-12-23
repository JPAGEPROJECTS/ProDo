plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Servidor: mismas variables que el APK del teléfono (apps/web/.env.apk, ignorado por git).
// Solo la URL y la clave pública; la seguridad está en RLS.
val servidor: Map<String, String> = rootDir.resolve("../web/.env.apk").let { archivo ->
    if (!archivo.exists()) emptyMap()
    else archivo.readLines().mapNotNull { linea ->
        Regex("""^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$""").find(linea)
            ?.let { it.groupValues[1] to it.groupValues[2].trim('"', '\'') }
    }.toMap()
}
fun variable(nombre: String) = servidor[nombre] ?: System.getenv(nombre) ?: ""

android {
    namespace = "com.prodo.reloj"
    compileSdk {
        version = release(37) { minorApiLevel = 2 } // Lo pide Compose 1.13
    }
    defaultConfig {
        // Distinto al del teléfono: con el mismo id, Galaxy Wearable desinstalaba la app del reloj
        applicationId = "com.prodo.app.reloj"
        minSdk = 30 // Wear OS 3 (Galaxy Watch 4 en adelante, Pixel Watch)
        targetSdk = 36
        // Minutos desde 1970 (lo pone scripts/apk-reloj.mjs): el reloj lo compara con el publicado
        versionCode = System.getenv("PRODO_VERSION_RELOJ")?.toIntOrNull() ?: 1
        versionName = "1.0"
        buildConfigField("String", "SUPABASE_URL", "\"${variable("NEXT_PUBLIC_SUPABASE_URL")}\"")
        buildConfigField("String", "SUPABASE_CLAVE", "\"${variable("NEXT_PUBLIC_SUPABASE_ANON_KEY")}\"")
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            // Se instala por fuera de Play, igual que el APK del teléfono: firma de depuración
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions {
        unitTests.isIncludeAndroidResources = true
        unitTests.all {
            it.systemProperty("robolectric.pixelCopyRenderMode", "hardware")
            it.systemProperty("capturas", rootDir.resolve("build/capturas").absolutePath)
            it.maxHeapSize = "2g"
        }
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2026.12.00"))
    implementation("androidx.activity:activity-compose:1.13.1")
    implementation("androidx.wear.compose:compose-material3:1.7.2")
    implementation("androidx.wear.compose:compose-foundation:1.7.2")
    implementation("androidx.wear.compose:compose-navigation:1.7.2")
    implementation("androidx.wear:wear-input:1.2.0")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.11.1")
    implementation("androidx.work:work-runtime-ktx:2.12.0")
    implementation("androidx.wear.tiles:tiles:1.6.2")
    implementation("androidx.wear.protolayout:protolayout:1.4.2")
    implementation("androidx.wear.protolayout:protolayout-material3:1.4.2")
    implementation("androidx.wear.watchface:watchface-complications-data-source-ktx:1.3.0")
    implementation("androidx.concurrent:concurrent-futures:1.3.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.18.1")
    testImplementation("com.squareup.okhttp3:mockwebserver:4.12.0")
    testImplementation("androidx.compose.ui:ui-test-junit4")
    testImplementation("androidx.wear.protolayout:protolayout-proto:1.4.2")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
