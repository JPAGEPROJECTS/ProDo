import { Capacitor } from "@capacitor/core";

/** true dentro del APK (Capacitor). */
export const esNativo = () => Capacitor.isNativePlatform();

/** Esquema para volver a la app después de iniciar sesión con Google en el APK. */
export const URL_RETORNO_NATIVO = "com.prodo.app://login";
