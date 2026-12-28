// ProDo para Windows: una ventana WinForms con WebView2 que carga la web publicada.
// Se compila con el csc.exe de .NET Framework (C# 5): ver build.mjs.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

[assembly: AssemblyTitle("ProDo")]
[assembly: AssemblyProduct("ProDo")]
[assembly: AssemblyDescription("ProDo para Windows")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace ProDo
{
    // Main no puede tocar tipos de WebView2: las DLL van dentro del exe y hay que registrar
    // antes el cargador (AssemblyResolve).
    internal static class Programa
    {
        public static string CarpetaDatos;
        public static int MensajeMostrar;

        [STAThread]
        private static void Main()
        {
            // PRODO_DATOS permite probar con un perfil aparte sin tocar el del usuario
            CarpetaDatos = Environment.GetEnvironmentVariable("PRODO_DATOS");
            if (string.IsNullOrEmpty(CarpetaDatos))
                CarpetaDatos = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ProDo");

            MensajeMostrar = Nativo.RegisterWindowMessage("ProDo.Mostrar");
            bool primera;
            using (var mutex = new Mutex(true, @"Local\ProDo.InstanciaUnica", out primera))
            {
                if (!primera)
                {
                    Nativo.AllowSetForegroundWindow(-1);
                    Nativo.PostMessage((IntPtr)0xffff, MensajeMostrar, IntPtr.Zero, IntPtr.Zero);
                    return;
                }
                AppDomain.CurrentDomain.AssemblyResolve += Resolver;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Arrancar();
                GC.KeepAlive(mutex);
            }
        }

        private static void Arrancar()
        {
            try
            {
                Directory.CreateDirectory(CarpetaDatos);
                Application.Run(new Ventana());
            }
            catch (Exception e)
            {
                MessageBox.Show("ProDo no pudo iniciarse.\n\n" + e.Message, "ProDo",
                    MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private static Assembly Resolver(object sender, ResolveEventArgs args)
        {
            var bytes = Recurso(new AssemblyName(args.Name).Name + ".dll");
            return bytes == null ? null : Assembly.Load(bytes);
        }

        public static byte[] Recurso(string nombre)
        {
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(nombre))
            {
                if (s == null) return null;
                var memoria = new MemoryStream();
                s.CopyTo(memoria);
                return memoria.ToArray();
            }
        }
    }

    internal sealed class Ventana : Form
    {
        private const string Origen = "https://prodo-one.vercel.app";
        private const string Inicio = Origen + "/?vista=hoy";
        private const string DescargaRuntime = "https://developer.microsoft.com/es-es/microsoft-edge/webview2/";

        // Tamaños en píxeles lógicos (96 ppp) del área de la página
        private const int AnchoMinimo = 320, AltoMinimo = 420;
        private const int AnchoInicial = 420, AltoInicial = 760;

        private const int MenuEncima = 0x1010, MenuRecargar = 0x1020, MenuInicio = 0x1030;

        private readonly WebView2 web = new WebView2();
        private Panel aviso;
        private Label avisoTexto;
        private Button avisoBoton;
        private bool cargoAlgunaVez;
        private bool maximizarAlMostrar;
        private bool oscuro;

        private string ArchivoVentana { get { return Path.Combine(Programa.CarpetaDatos, "ventana.ini"); } }

        public Ventana()
        {
            Text = "ProDo";
            AutoScaleMode = AutoScaleMode.None;
            Font = new Font("Segoe UI", 10f);
            StartPosition = FormStartPosition.Manual;
            oscuro = TemaOscuro();
            web.Dock = DockStyle.Fill;
            CrearAviso();
            Controls.Add(aviso);
            Controls.Add(web);
            RestaurarVentana();
            PintarTema();
        }

        // ---------- Ventana: tamaño, posición, menú de sistema y tema ----------

        private float Escala
        {
            get { return IsHandleCreated ? Nativo.GetDpiForWindow(Handle) / 96f : 1f; }
        }

        private void RestaurarVentana()
        {
            var datos = new Dictionary<string, int>();
            try
            {
                foreach (var linea in File.ReadAllLines(ArchivoVentana))
                {
                    var partes = linea.Split('=');
                    int valor;
                    if (partes.Length == 2 && int.TryParse(partes[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out valor))
                        datos[partes[0]] = valor;
                }
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }

            TopMost = datos.ContainsKey("encima") && datos["encima"] == 1;
            if (datos.ContainsKey("x") && datos.ContainsKey("y") && datos.ContainsKey("ancho") && datos.ContainsKey("alto"))
            {
                var r = new Rectangle(datos["x"], datos["y"], datos["ancho"], datos["alto"]);
                if (Visible_(r))
                {
                    Bounds = r;
                    maximizarAlMostrar = datos.ContainsKey("maximizada") && datos["maximizada"] == 1;
                    return;
                }
            }
            // Primera vez (o posición fuera de pantalla): centrada, estrecha como una lista de tareas
            var area = Screen.PrimaryScreen.WorkingArea;
            float e;
            using (var g = Graphics.FromHwnd(IntPtr.Zero)) e = g.DpiX / 96f;
            var tam = new Size(
                Math.Min((int)(AnchoInicial * e), area.Width),
                Math.Min((int)(AltoInicial * e), area.Height));
            Bounds = new Rectangle(area.X + (area.Width - tam.Width) / 2,
                area.Y + (area.Height - tam.Height) / 2, tam.Width, tam.Height);
        }

        // Debe quedar a la vista un trozo suficiente de la barra de título para poder moverla
        private static bool Visible_(Rectangle r)
        {
            var barra = new Rectangle(r.X + 8, r.Y, Math.Max(1, r.Width - 16), 32);
            foreach (var pantalla in Screen.AllScreens)
            {
                var cruce = Rectangle.Intersect(pantalla.WorkingArea, barra);
                if (cruce.Width >= 100 && cruce.Height >= 16) return true;
            }
            return false;
        }

        private void GuardarVentana()
        {
            var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            var maximizada = WindowState == FormWindowState.Maximized ||
                (WindowState == FormWindowState.Minimized && maximizarAlMostrar);
            try
            {
                File.WriteAllLines(ArchivoVentana, new[] {
                    "x=" + r.X, "y=" + r.Y, "ancho=" + r.Width, "alto=" + r.Height,
                    "maximizada=" + (maximizada ? 1 : 0), "encima=" + (TopMost ? 1 : 0) });
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            var modulo = Nativo.GetModuleHandle(null);
            // 32512 es el icono que csc incrusta con /win32icon; se pide al tamaño exacto de cada uso
            for (int tipo = 0; tipo <= 1; tipo++)
            {
                int lado = Nativo.GetSystemMetricsForDpi(tipo == 0 ? 49 : 11, Nativo.GetDpiForWindow(Handle));
                var icono = Nativo.LoadImage(modulo, (IntPtr)32512, 1, lado, lado, 0);
                if (icono != IntPtr.Zero) Nativo.SendMessage(Handle, 0x80, (IntPtr)tipo, icono);
            }
            var menu = Nativo.GetSystemMenu(Handle, false);
            Nativo.AppendMenu(menu, 0x800, IntPtr.Zero, null);
            Nativo.AppendMenu(menu, TopMost ? 0x8 : 0, (IntPtr)MenuEncima, "Siempre visible");
            Nativo.AppendMenu(menu, 0, (IntPtr)MenuRecargar, "Recargar\tF5");
            Nativo.AppendMenu(menu, 0, (IntPtr)MenuInicio, "Ir al inicio");
            PintarBarra();
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == Programa.MensajeMostrar)
            {
                if (WindowState == FormWindowState.Minimized) Nativo.ShowWindow(Handle, 9);
                Activate();
                Nativo.SetForegroundWindow(Handle);
                return;
            }
            if (m.Msg == 0x112) // WM_SYSCOMMAND
            {
                int orden = m.WParam.ToInt32() & 0xFFF0;
                if (orden == MenuEncima)
                {
                    TopMost = !TopMost;
                    Nativo.CheckMenuItem(Nativo.GetSystemMenu(Handle, false), MenuEncima, TopMost ? 0x8 : 0);
                    return;
                }
                if (orden == MenuRecargar) { Recargar(); return; }
                if (orden == MenuInicio) { if (web.CoreWebView2 != null) web.CoreWebView2.Navigate(Inicio); return; }
            }
            if (m.Msg == 0x2E0) // WM_DPICHANGED: se cambió de monitor o de escala
            {
                var r = (Nativo.RECT)Marshal.PtrToStructure(m.LParam, typeof(Nativo.RECT));
                base.WndProc(ref m);
                Bounds = Rectangle.FromLTRB(r.Left, r.Top, r.Right, r.Bottom);
                return;
            }
            base.WndProc(ref m);
            if (m.Msg == 0x24) // WM_GETMINMAXINFO: mínimo de 320x420 lógicos para la página
            {
                var info = (Nativo.MINMAXINFO)Marshal.PtrToStructure(m.LParam, typeof(Nativo.MINMAXINFO));
                float e = Escala;
                var bordes = Size - ClientSize;
                info.ptMinTrackSize.X = (int)Math.Round(AnchoMinimo * e) + bordes.Width;
                info.ptMinTrackSize.Y = (int)Math.Round(AltoMinimo * e) + bordes.Height;
                Marshal.StructureToPtr(info, m.LParam, false);
            }
            if (m.Msg == 0x1A && Marshal.PtrToStringAuto(m.LParam) == "ImmersiveColorSet") // WM_SETTINGCHANGE
            {
                oscuro = TemaOscuro();
                PintarTema();
                PintarBarra();
            }
        }

        private static bool TemaOscuro()
        {
            var v = Registry.GetValue(
                @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
                "AppsUseLightTheme", 1);
            return v is int && (int)v == 0;
        }

        private void PintarBarra()
        {
            int valor = oscuro ? 1 : 0;
            Nativo.DwmSetWindowAttribute(Handle, 20, ref valor, 4);
        }

        // Fondo y pantalla de aviso con los tonos de la web (evita el destello blanco al abrir)
        private void PintarTema()
        {
            var fondo = oscuro ? Color.FromArgb(11, 11, 13) : Color.FromArgb(250, 250, 249);
            var texto = oscuro ? Color.FromArgb(236, 236, 240) : Color.FromArgb(28, 28, 33);
            BackColor = fondo;
            web.DefaultBackgroundColor = fondo;
            aviso.BackColor = fondo;
            avisoTexto.ForeColor = texto;
        }

        // ---------- Aviso sin conexión ----------

        private void CrearAviso()
        {
            aviso = new Panel { Dock = DockStyle.Fill, Visible = false };
            avisoTexto = new Label { TextAlign = ContentAlignment.MiddleCenter };
            avisoBoton = new Button
            {
                Text = "Reintentar",
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(79, 70, 229),
                ForeColor = Color.White,
                Cursor = Cursors.Hand
            };
            avisoBoton.FlatAppearance.BorderSize = 0;
            avisoBoton.Click += delegate { Recargar(); };
            aviso.Controls.Add(avisoTexto);
            aviso.Controls.Add(avisoBoton);
            aviso.Layout += delegate
            {
                float e = Escala;
                int margen = (int)(24 * e), alto = (int)(140 * e);
                int centro = aviso.ClientSize.Height / 2;
                avisoTexto.SetBounds(margen, centro - alto, Math.Max(0, aviso.ClientSize.Width - 2 * margen), alto);
                avisoBoton.Size = new Size((int)(160 * e), (int)(44 * e));
                avisoBoton.Location = new Point((aviso.ClientSize.Width - avisoBoton.Width) / 2, centro + (int)(12 * e));
            };
        }

        private void MostrarAviso()
        {
            avisoTexto.Text = "No se pudo abrir ProDo.\n\nRevisa tu conexión a internet y vuelve a intentarlo.";
            avisoBoton.Enabled = true;
            aviso.Visible = true;
            aviso.BringToFront();
            avisoBoton.Focus();
        }

        private void Recargar()
        {
            if (web.CoreWebView2 == null) return;
            avisoBoton.Enabled = false;
            if (cargoAlgunaVez) web.CoreWebView2.Reload();
            else web.CoreWebView2.Navigate(Inicio);
        }

        protected override bool ProcessCmdKey(ref Message msg, Keys tecla)
        {
            // Con la página a la vista, F5 y Ctrl+R los atiende el propio WebView2
            if (aviso.Visible && (tecla == Keys.F5 || tecla == (Keys.Control | Keys.R)))
            {
                Recargar();
                return true;
            }
            return base.ProcessCmdKey(ref msg, tecla);
        }

        // ---------- WebView2 ----------

        protected override async void OnShown(EventArgs e)
        {
            base.OnShown(e);
            if (maximizarAlMostrar) WindowState = FormWindowState.Maximized;
            try
            {
                await IniciarWeb();
            }
            catch (WebView2RuntimeNotFoundException)
            {
                FaltaRuntime();
            }
            catch (Exception error)
            {
                if (IsDisposed) return;
                MessageBox.Show(this, "No se pudo iniciar el navegador interno.\n\n" + error.Message, "ProDo",
                    MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
            }
        }

        private void FaltaRuntime()
        {
            var r = MessageBox.Show(this,
                "Para usar ProDo falta Microsoft Edge WebView2 Runtime.\n\nDescárgalo desde:\n" +
                DescargaRuntime + "\n\n¿Abrir la página de descarga ahora?",
                "ProDo", MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
            if (r == DialogResult.Yes) AbrirFuera(DescargaRuntime);
            Close();
        }

        private async Task IniciarWeb()
        {
            // El cargador nativo no puede cargarse desde memoria: se deja en la carpeta de datos
            var bytes = Programa.Recurso("WebView2Loader.dll");
            var carpeta = Path.Combine(Programa.CarpetaDatos, "bin", typeof(CoreWebView2).Assembly.GetName().Version.ToString());
            var cargador = Path.Combine(carpeta, "WebView2Loader.dll");
            Directory.CreateDirectory(carpeta);
            if (!File.Exists(cargador) || new FileInfo(cargador).Length != bytes.Length)
                File.WriteAllBytes(cargador, bytes);
            CoreWebView2Environment.SetLoaderDllFolderPath(carpeta);

            var entorno = await CoreWebView2Environment.CreateAsync(
                null, Path.Combine(Programa.CarpetaDatos, "WebView2"),
                new CoreWebView2EnvironmentOptions { Language = "es" });
            await web.EnsureCoreWebView2Async(entorno);
            if (IsDisposed) return;

            var nucleo = web.CoreWebView2;
            nucleo.Settings.IsStatusBarEnabled = false;
            nucleo.Settings.AreDevToolsEnabled = false;
            nucleo.NavigationStarting += AlNavegar;
            nucleo.NavigationCompleted += AlTerminar;
            nucleo.NewWindowRequested += AlPedirVentana;
            nucleo.PermissionRequested += AlPedirPermiso;
            nucleo.DocumentTitleChanged += delegate { Text = "ProDo"; };
            nucleo.WindowCloseRequested += delegate { Close(); };

            // WebView2 no muestra las notificaciones del service worker: se hacen desde la página
            await nucleo.AddScriptToExecuteOnDocumentCreatedAsync(
                "if (location.origin === '" + Origen + "' && window.ServiceWorkerRegistration && window.Notification) {" +
                "  ServiceWorkerRegistration.prototype.showNotification = function (titulo, opciones) {" +
                "    var o = Object.assign({}, opciones); delete o.actions;" +
                "    var n = new Notification(titulo, o);" +
                "    n.onclick = function () { window.focus(); };" +
                "    return Promise.resolve();" +
                "  };" +
                "}");

            nucleo.Navigate(Inicio);
            web.Focus();
        }

        private static bool EsPropio(Uri u)
        {
            return u.Scheme == "https" && u.Host == new Uri(Origen).Host;
        }

        // Sitios del inicio de sesión (Supabase y Google) que deben quedarse dentro de la app
        private static bool EsDeAcceso(Uri u)
        {
            if (u.Scheme != "https") return false;
            var h = u.Host;
            return h.EndsWith(".supabase.co") || h.StartsWith("accounts.google.") ||
                h == "accounts.youtube.com" || h.EndsWith(".google.com");
        }

        private void AlNavegar(object sender, CoreWebView2NavigationStartingEventArgs e)
        {
            Uri destino;
            if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out destino)) return;
            if (destino.Scheme == "about" || destino.Scheme == "data" || destino.Scheme == "blob") return;
            if (EsPropio(destino) || EsDeAcceso(destino)) return;
            // A mitad de un inicio de sesión (p. ej. el proveedor de una empresa) no se interrumpe
            Uri actual = web.Source;
            if (destino.Scheme == "https" && actual != null && actual.Scheme == "https" && !EsPropio(actual)) return;
            e.Cancel = true;
            AbrirFuera(e.Uri);
        }

        private void AlPedirVentana(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            Uri destino;
            if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out destino)) return;
            if (destino.Scheme == "about" || destino.Scheme == "blob" || destino.Scheme == "data") return;
            e.Handled = true;
            AbrirFuera(e.Uri);
        }

        // Solo se abren fuera direcciones web, de correo o de teléfono: nunca archivos ni programas
        private static void AbrirFuera(string url)
        {
            Uri u;
            if (!Uri.TryCreate(url, UriKind.Absolute, out u)) return;
            if (u.Scheme != "http" && u.Scheme != "https" && u.Scheme != "mailto" && u.Scheme != "tel") return;
            try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); }
            catch (System.ComponentModel.Win32Exception) { }
        }

        private void AlPedirPermiso(object sender, CoreWebView2PermissionRequestedEventArgs e)
        {
            if (e.PermissionKind != CoreWebView2PermissionKind.Notifications) return;
            Uri u;
            bool propio = Uri.TryCreate(e.Uri, UriKind.Absolute, out u) && EsPropio(u);
            e.State = propio ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
        }

        private void AlTerminar(object sender, CoreWebView2NavigationCompletedEventArgs e)
        {
            if (e.IsSuccess)
            {
                cargoAlgunaVez = true;
                aviso.Visible = false;
                web.Focus();
                return;
            }
            // Cancelada = enlace que se abrió fuera o navegación reemplazada por otra
            if (e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled ||
                e.WebErrorStatus == CoreWebView2WebErrorStatus.ConnectionAborted)
            {
                avisoBoton.Enabled = true;
                return;
            }
            if (!cargoAlgunaVez) MostrarAviso();
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            GuardarVentana();
            base.OnFormClosing(e);
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            // Recordar si estaba maximizada aunque se cierre minimizada
            if (WindowState != FormWindowState.Minimized && IsHandleCreated && Visible)
                maximizarAlMostrar = WindowState == FormWindowState.Maximized;
        }
    }

    internal static class Nativo
    {
        [StructLayout(LayoutKind.Sequential)]
        public struct RECT { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        public struct MINMAXINFO
        {
            public Point ptReserved, ptMaxSize, ptMaxPosition, ptMinTrackSize, ptMaxTrackSize;
        }

        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int RegisterWindowMessage(string nombre);
        [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
        [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
        [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int pid);
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int orden);
        [DllImport("user32.dll")] public static extern int GetDpiForWindow(IntPtr h);
        [DllImport("user32.dll")] public static extern int GetSystemMetricsForDpi(int indice, int dpi);
        [DllImport("user32.dll")] public static extern IntPtr GetSystemMenu(IntPtr h, bool restaurar);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool AppendMenu(IntPtr menu, int banderas, IntPtr id, string texto);
        [DllImport("user32.dll")] public static extern int CheckMenuItem(IntPtr menu, int id, int banderas);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr LoadImage(IntPtr modulo, IntPtr nombre, int tipo, int ancho, int alto, int banderas);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr GetModuleHandle(string nombre);
        [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int atributo, ref int valor, int tam);
    }
}
