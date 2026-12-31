// /abrir: destino https del widget de iPhone para volver a la app añadida a la pantalla de inicio.
// No pide sesión ni carga la app. La lógica va en un script en línea para que corra antes de hidratar:
// - iPhone/iPad en el navegador: intenta webapp:// (una vez) y deja el botón y el enlace a la vista.
// - Dentro de la app instalada, Android o computadora: va directo a la app web.
// El destino siempre es de este mismo sitio: solo se aceptan vista, grupo y tarea ya validados.
import { ArrowUpRight, Check } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Abrir ProDo", robots: { index: false } };

const script = `(function(){
var p=new URLSearchParams(location.search),q=[],
U=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
V=['hoy','proximas','asignadas','bandeja','compartidas','todas','estadisticas'],
g=p.get('grupo'),v=p.get('vista'),t=p.get('tarea');
if(g&&U.test(g))q.push('grupo='+g);else q.push('vista='+(V.indexOf(v)>=0?v:'hoy'));
if(t&&U.test(t))q.push('tarea='+t);
var destino='/?'+q.join('&'),n=navigator,
ios=/iPhone|iPad|iPod/.test(n.userAgent)||(n.platform==='MacIntel'&&n.maxTouchPoints>1),
instalada=n.standalone===true||matchMedia('(display-mode: standalone)').matches;
if(!ios||instalada){location.replace(destino);return;}
var app='webapp://'+location.host+destino;
document.getElementById('abrir-app').setAttribute('href',app);
document.getElementById('seguir-web').setAttribute('href',destino);
try{var k='prodo-abrir';if(sessionStorage.getItem(k)===destino)return;sessionStorage.setItem(k,destino);}catch(e){}
setTimeout(function(){location.href=app;},100);
})()`;

export default function Abrir() {
  return (
    <main
      className="flex min-h-dvh flex-col items-center justify-center overflow-y-auto px-6 text-center"
      style={{
        paddingTop: "max(24px, env(safe-area-inset-top))",
        paddingBottom: "max(24px, env(safe-area-inset-bottom))",
      }}
    >
      <div className="w-full max-w-xs">
        <div aria-hidden className="mx-auto grid h-14 w-14 place-items-center rounded-[14px] bg-accent text-accent-ink">
          <Check size={32} strokeWidth={2.8} />
        </div>
        <h1 className="titulo-display mt-5 text-3xl">ProDo</h1>
        <p className="mt-2 text-sm text-muted">
          Si la app no se abrió sola, toca el botón. Funciona cuando ProDo está en tu pantalla de inicio.
        </p>
        <a
          id="abrir-app"
          href="webapp://prodo-one.vercel.app/?vista=hoy"
          suppressHydrationWarning
          className="mt-8 flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-accent px-5 font-semibold text-accent-ink transition-opacity duration-150 active:opacity-80"
        >
          Abrir ProDo
          <ArrowUpRight size={20} strokeWidth={2} aria-hidden />
        </a>
        {/* Carga completa a propósito: sale de esta página hacia la app */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a
          id="seguir-web"
          href="/?vista=hoy"
          suppressHydrationWarning
          className="mt-3 flex min-h-11 items-center justify-center rounded-[14px] text-sm text-text-2 underline underline-offset-4 transition-colors duration-150 hover:text-text"
        >
          Seguir en Safari
        </a>
      </div>
      <script dangerouslySetInnerHTML={{ __html: script }} />
    </main>
  );
}
