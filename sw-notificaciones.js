// Parte del service worker de la PWA (agrégalo a tu sw.js)
// Muestra la notificación y, al tocarla, abre la tarea o el grupo.

self.addEventListener('push', (event) => {
  const datos = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(datos.titulo || 'Nueva notificación', {
      body: datos.cuerpo || '',
      icon: '/icono-192.png',
      badge: '/badge-72.png',
      data: { url: datos.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data.url;
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      const abierta = ventanas.find((v) => 'focus' in v);
      if (abierta) {
        abierta.navigate(url);
        return abierta.focus();
      }
      return clients.openWindow(url);
    })
  );
});

// En la app (no en el service worker), después de que el usuario acepte los permisos:
//
// async function activarNotificaciones(supabase, vapidPublica) {
//   const permiso = await Notification.requestPermission();
//   if (permiso !== 'granted') return;
//   const registro = await navigator.serviceWorker.ready;
//   const sub = await registro.pushManager.subscribe({
//     userVisibleOnly: true,
//     applicationServerKey: vapidPublica,
//   });
//   const { endpoint, keys } = sub.toJSON();
//   const { data: { user } } = await supabase.auth.getUser();
//   await supabase.from('suscripciones_push').upsert(
//     { usuario_id: user.id, plataforma: 'web', endpoint, p256dh: keys.p256dh, auth: keys.auth },
//     { onConflict: 'endpoint' }
//   );
// }
