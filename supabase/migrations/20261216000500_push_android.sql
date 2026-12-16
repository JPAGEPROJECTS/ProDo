-- El APK recibe avisos por Firebase Cloud Messaging: el token se guarda como dispositivo 'android'
alter table prodo.suscripciones_push drop constraint if exists suscripciones_push_plataforma_check;
alter table prodo.suscripciones_push
  add constraint suscripciones_push_plataforma_check check (plataforma in ('web', 'expo', 'android'));
