// The host owns the visible edge, not a desktop-sized input surface.
// Requires only .NET Framework 4.8, the bundled WebView2 SDK and the system runtime.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Timer = System.Windows.Forms.Timer;

public sealed class LayoutState {
    public double[][] bounds { get; set; }
    public bool wide { get; set; }
    public bool prompt { get; set; }
    public bool launchHome { get; set; }
    public bool moving { get; set; }
    public bool tracking { get; set; }
    public bool lip { get; set; }
    public double[] turn { get; set; }
    public string edge { get; set; }
    public Dictionary<string,string> prefs { get; set; }
    public double scale { get; set; }
}

sealed class Toda : Form {
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    readonly string data;
    readonly bool check;
    readonly WebView2 view = new WebView2();
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 32768 };
    readonly Timer pointer = new Timer { Interval = 34 };
    readonly NotifyIcon tray = new NotifyIcon();
    readonly Process service = new Process();
    readonly Stopwatch clock = Stopwatch.StartNew();
    readonly List<Rectangle> hits = new List<Rectangle>();
    Rectangle area;
    bool wide, closing, pinned, ready, started, moving, tracking;
    long entered = -1, left = -1;
    double scale = 1;
    string page, prefsFile;
    static int exitCode = 1;
    // Distinct from black eyes and the #050505 handle. Key only the empty
    // pixels behind the side portraits, leaving all other surfaces unchanged.
    static readonly Color SideKey = Color.FromArgb(1, 2, 3);
    static readonly Regex Update = new Regex(
        @"^https://github\.com/JessYLBYN/Toda/releases/download/v([0-9]+\.[0-9]+\.[0-9]+)/Toda-v\1-Windows-x64\.msi\z");
    static readonly string[] Keys = { "toda.ui.v1", "toda.panel.v1" };

    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams {
        get { var cp = base.CreateParams; cp.ExStyle |= 0x80; return cp; } // tool window
    }
    [STAThread] static int Main(string[] args) {
        SetProcessDPIAware();
        bool check = args.Length == 1 && args[0] == "--smoke-test";
        bool first;
        using (var singleton = new Mutex(true, check ? null : @"Local\TodaDesktop", out first)) {
            if (!first) return 0;
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var form = new Toda(check)) Application.Run(form);
        }
        return exitCode;
    }

    Toda(bool smoke) {
        check = smoke;
        data = check ? Path.Combine(Path.GetTempPath(), "TodaCheck-" + Guid.NewGuid().ToString("N")) :
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Toda");
        Directory.CreateDirectory(data);
        prefsFile = Path.Combine(data, "display.json");
        area = Screen.PrimaryScreen.WorkingArea;
        Text = "Toda";
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        TopMost = !check;
        BackColor = Color.Black;
        Bounds = new Rectangle(area.Location, new Size(1,1));
        view.Size = area.Size;
        view.DefaultBackgroundColor = Color.Transparent;
        Controls.Add(view);
        if (!check) {
            var menu = new ContextMenuStrip();
            menu.Items.Add("Toda", null, delegate { Reveal(); });
            menu.Items.Add(Application.CurrentCulture.TwoLetterISOLanguageName == "zh" ? "退出" : "Quit",
                null, delegate { Close(); });
            tray.ContextMenuStrip = menu;
            tray.Text = "Toda";
            tray.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            tray.MouseClick += (s,e) => { if (e.Button == MouseButtons.Left) Reveal(); };
            tray.BalloonTipClicked += delegate { Reveal(false); };
            tray.Visible = true;
        }
        pointer.Tick += delegate { Track(); };
        Shown += async delegate {
            try { await StartAsync(); }
            catch (WebView2RuntimeNotFoundException) {
                if (!check && MessageBox.Show("Toda needs Microsoft Edge WebView2 Runtime.\n打开微软官方下载页面？",
                    "Toda", MessageBoxButtons.YesNo) == DialogResult.Yes)
                    Process.Start("https://developer.microsoft.com/microsoft-edge/webview2/");
                Fail("WebView2 runtime missing");
            }
            catch (Exception e) { Fail("Startup " + e.GetType().Name + " " + e.HResult); }
        };
    }

    protected override void OnFormClosed(FormClosedEventArgs e) {
        closing = true;
        pointer.Stop();
        pointer.Dispose();
        tray.Visible = false;
        tray.Dispose();
        view.Dispose();
        if (started && !service.HasExited) {
            service.StandardInput.Close();
            if (!service.WaitForExit(3000)) service.Kill();
        }
        service.Dispose();
        base.OnFormClosed(e);
    }
    void Fail(string reason) {
        if (closing) return;
        exitCode = 1;
        if (check) Console.Error.WriteLine("FAIL: " + reason);
        else if (reason != "WebView2 runtime missing")
            MessageBox.Show("Toda could not start. 请重新打开 Toda。\n" + reason, "Toda");
        Close();
    }
    void Reveal(bool home = true) {
        if (ready) { pinned = true; view.ExecuteScriptAsync(home ? "TodaSurface.openHome()" : "TodaSurface.show()"); }
    }

    async Task StartAsync() {
        service.StartInfo = new ProcessStartInfo(Path.Combine(root, @"python\python.exe"), "-I -B -u service.py") {
            UseShellExecute = false, WorkingDirectory = root, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardInput = true, RedirectStandardError = true
        };
        var env = service.StartInfo.EnvironmentVariables;
        if (check) {
            env["LOCALAPPDATA"] = data; env["USERPROFILE"] = data;
            env["TODA_USAGE_DIR"] = Path.Combine(data, "usage");
            env["TODA_RELEASE_REPOSITORY"] = "";
        }
        service.ErrorDataReceived += (s, e) => { if (check && e.Data != null) Console.Error.WriteLine(e.Data); };
        service.Start();
        started = true;
        service.BeginErrorReadLine();
        var read = service.StandardOutput.ReadLineAsync();
        if (await Task.WhenAny(read, Task.Delay(15000)) != read) throw new TimeoutException();
        page = await read;
        if (page == null || !Regex.IsMatch(page, @"^http://127\.0\.0\.1:[0-9]{4,5}/notch-preview\.html$"))
            throw new InvalidDataException();
        MonitorService();
        var runtime = await CoreWebView2Environment.CreateAsync(null, Path.Combine(data, "WebView2"));
        await view.EnsureCoreWebView2Async(runtime);
        var core = view.CoreWebView2;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.NavigationStarting += (s,e) => { e.Cancel = e.Uri != page; };
        core.NewWindowRequested += (s,e) => {
            e.Handled = true;
            if (e.IsUserInitiated && Update.IsMatch(e.Uri)) Process.Start(e.Uri);
        };
        core.PermissionRequested += (s,e) => { e.State = CoreWebView2PermissionState.Deny; };
        core.WebMessageReceived += (s,e) => {
            if (e.Source != page || e.WebMessageAsJson.Length > 32768) return;
            try { Apply(json.Deserialize<LayoutState>(e.WebMessageAsJson)); }
            catch (Exception err) { if (check) Fail("Layout " + err.GetType().Name); }
        };
        var prefs = new Dictionary<string,string>();
        try {
            if (File.Exists(prefsFile) && new FileInfo(prefsFile).Length < 32768)
                prefs = Filter(json.Deserialize<Dictionary<string,string>>(File.ReadAllText(prefsFile)));
        } catch (Exception) { /* Ignore an invalid prior display preference. */ }
        string script =
            "if (window.top === window && location.href === " + json.Serialize(page) + ") {\n" +
            "window.todaScreen=[30,0,0]; window.todaWindows=true;" +
            "window.webkit={messageHandlers:{toda:{postMessage:m=>chrome.webview.postMessage({...m,scale:devicePixelRatio})}}};" +
            "for(const [k,v] of Object.entries(" + json.Serialize(prefs) + ")) localStorage.setItem(k,v);" +
            "document.addEventListener('DOMContentLoaded',()=>{" +
            "document.head.appendChild(document.createElement('style')).textContent=" +
            json.Serialize(File.ReadAllText(Path.Combine(root,"Surface.css"))) + ";\n" +
            File.ReadAllText(Path.Combine(root,"Surface.js")) + "\n},{once:true});\n}";
        await core.AddScriptToExecuteOnDocumentCreatedAsync(script);
        core.Navigate(page);
        for (int i=0; !ready && i<250 && !closing; ++i) await Task.Delay(100);
        if (closing) return;
        if (!ready) { Fail("No layout from WebView2"); return; }
        if (check) await Verify();
        else { exitCode = 0; pointer.Start(); }
    }

    async void MonitorService() {
        try {
            while (!closing) {
                var line = await service.StandardOutput.ReadLineAsync();
                if (line == null) break;
                if (line == "TODA_CONFIRMATION" && !closing && !check)
                    tray.ShowBalloonTip(5000,"Toda",Application.CurrentCulture.TwoLetterISOLanguageName == "zh" ?
                        "小队长需要你确认" : "A captain needs your confirmation", ToolTipIcon.Info);
            }
        } catch (IOException) {} catch (ObjectDisposedException) {}
        if (!closing) Fail("Local service stopped");
    }
    static Dictionary<string,string> Filter(Dictionary<string,string> prefs) {
        var safe = new Dictionary<string,string>();
        if (prefs != null) foreach (var k in Keys)
            if (prefs.ContainsKey(k) && prefs[k] != null && prefs[k].Length <= 2048) safe[k] = prefs[k];
        return safe;
    }
    void Apply(LayoutState m) {
        if (m.launchHome) { Reveal(); return; }
        if (m.prefs != null) {
            File.WriteAllText(prefsFile, json.Serialize(Filter(m.prefs)));
            return;
        }
        if (m.bounds == null || m.bounds.Length > 32 || !(m.scale >= .5 && m.scale <= 8)) return;
        var list = new List<Rectangle>();
        var box = Rectangle.Empty;
        foreach (var b in m.bounds) {
            if (b.Length != 4) return;
            var r = Rectangle.FromLTRB((int)Math.Floor(b[0]*m.scale), (int)Math.Floor(b[1]*m.scale),
                                       (int)Math.Ceiling(b[2]*m.scale), (int)Math.Ceiling(b[3]*m.scale));
            r.Intersect(new Rectangle(Point.Empty,area.Size));
            if (r.Width <= 0 || r.Height <= 0) continue;
            list.Add(r);
            box = list.Count == 1 ? r : Rectangle.Union(box,r);
        }
        if (list.Count == 0 || box.Width > 1050*m.scale || box.Height > 900*m.scale) return;
        var region = new Region();
        region.MakeEmpty();
        bool side = m.lip && (m.edge=="left" || m.edge=="right");
        if (side) {
            // Surface.js sends the optional rail first, followed by the
            // handle and then the optional task tooltip.
            int handle = list.Count == 1 ? 0 : 1;
            for (int i = 0; i < list.Count; ++i) {
                if (i == handle) continue;
                var r = list[i];
                region.Union(new Rectangle(r.Left-box.Left,r.Top-box.Top,r.Width,r.Height));
            }
            using (var path = new GraphicsPath())
            using (var transform = new Matrix((float)(m.edge=="right"?-m.scale:m.scale),0,0,
                                             (float)m.scale,m.edge=="right"?box.Width:0,list[handle].Top-box.Top)) {
                path.AddBezier(0,0,0,11,12,10,12,21);
                path.AddLine(12,21,12,43);
                path.AddBezier(12,43,12,54,0,53,0,64);
                path.CloseFigure();
                path.Transform(transform);
                region.Union(path);
            }
        } else if (m.moving && m.turn!=null && m.turn.Length==2 && m.turn[0]>=-90 &&
                   m.turn[0]<=0 && m.turn[1]>=44 && m.turn[1]<=300) {
            float d=(float)(44*m.scale), len=(float)(m.turn[1]*m.scale);
            using (var path=new GraphicsPath())
            using (var transform=new Matrix()) {
                path.AddArc(-len/2,-d/2,d,d,90,180);
                path.AddArc(len/2-d,-d/2,d,d,270,180);
                path.CloseFigure();
                transform.Translate(box.Width/2f,box.Height/2f);
                transform.Rotate((float)m.turn[0]);
                path.Transform(transform);
                region.Union(path);
            }
        } else if (m.moving && box.Width>2 && box.Height>2) {
            int d=Math.Min(Math.Min(box.Width,box.Height),(int)(40*m.scale));
            using (var path=new GraphicsPath()) {
                path.AddArc(0,0,d,d,180,90);path.AddArc(box.Width-d,0,d,d,270,90);
                path.AddArc(box.Width-d,box.Height-d,d,d,0,90);path.AddArc(0,box.Height-d,d,d,90,90);
                path.CloseFigure();
                region.Union(path);
            }
        } else {
            foreach (var r in list) region.Union(new Rectangle(r.Left-box.Left,r.Top-box.Top,r.Width,r.Height));
        }
        hits.Clear(); hits.AddRange(list);
        if (moving && !m.moving) {
            var cursor = Cursor.Position;
            cursor.Offset(-area.Left,-area.Top);
            bool inside = hits.Exists(r=>r.Contains(cursor));
            entered = inside ? long.MaxValue : -1;
            left = !inside && m.wide ? clock.ElapsedMilliseconds : -1;
        }
        moving=m.moving;tracking=m.tracking;
        wide = m.wide; scale = m.scale;
        SuspendLayout();
        // Without a colour key the transparent WebView2 rail exposes the
        // rectangular black Form. Retain the exact handle path when idle.
        bool portraits = side && list.Count > 1;
        if (portraits != (TransparencyKey == SideKey)) {
            TransparencyKey = portraits ? SideKey : Color.Empty;
            BackColor = portraits ? SideKey : Color.Black;
            view.DefaultBackgroundColor = portraits ? SideKey : Color.Transparent;
        }
        Bounds = new Rectangle(area.Left+box.Left,area.Top+box.Top,box.Width,box.Height);
        view.Bounds = new Rectangle(-box.Left,-box.Top,area.Width,area.Height);
        Region = region;
        ResumeLayout();
        ready = true;
    }

    void Track() {
        var next = Screen.PrimaryScreen.WorkingArea;
        if (next != area) {
            area = next;
            view.Size = area.Size;
            view.ExecuteScriptAsync("TodaSurface.screen(30,0,0)");
        }
        var p = Cursor.Position;
        p.Offset(-area.Left,-area.Top);
        var now = clock.ElapsedMilliseconds;
        if (tracking) {
            view.ExecuteScriptAsync("window.TodaDocking?.nativePointer("+(int)(p.X/scale)+","+(int)(p.Y/scale)+","+
                ((MouseButtons & MouseButtons.Left)!=0?"true":"false")+")");
            return;
        }
        if (moving) return;
        if (hits.Exists(r=>r.Contains(p))) {
            pinned = false;
            left = -1;
            if (entered < 0) entered = now;
            if (!wide && now-entered >= 130) {
                entered = long.MaxValue;
                view.ExecuteScriptAsync("TodaSurface.enter(" + (int)(p.X/scale) + "," + (int)(p.Y/scale) + ")");
            }
        } else {
            if (entered >= 0) left = now;
            entered = -1;
            if (!pinned && left >= 0 && now-left >= 300 && MouseButtons == MouseButtons.None) {
                left = -1;
                view.ExecuteScriptAsync("TodaSurface.hide()");
            }
        }
    }

    async Task Verify() {
        await Task.Delay(1500);
        if (wide || await view.ExecuteScriptAsync("!!(window.notchChat && window.TodaSurface && document.querySelector('#connections[open] input[name=agent][value=codex]'))") != "true")
            throw new InvalidOperationException("First launch consent missing");
        Reveal();
        await Task.Delay(650);
        if (!wide || Width < 300) throw new InvalidOperationException("Onboarding did not open");
        await view.ExecuteScriptAsync("document.getElementById('connections').close()");
        await Task.Delay(900);
        if (!wide || await view.ExecuteScriptAsync("!document.getElementById('dropdown').inert") != "true")
            throw new InvalidOperationException("Home did not open");
        await view.ExecuteScriptAsync("TodaSurface.hide(true)");
        await Task.Delay(950);
        if (wide || Width > 450*scale) throw new InvalidOperationException("Panel failed to collapse");
        foreach (string edge in new [] { "left", "right" }) {
            var full = await view.ExecuteScriptAsync(
                "TodaPreferences.dockTo('" + edge + "');" +
                "window.dispatchEvent(new CustomEvent('notch:tasks',{detail:notchCaptains.demo()}));" +
                "document.querySelector('#captainRail img').offsetWidth===64");
            for (int i=0; i<20 && TransparencyKey!=SideKey; ++i) await Task.Delay(25);
            if (full!="true" || TransparencyKey!=SideKey || BackColor!=SideKey)
                throw new InvalidOperationException("Side portrait transparency missing");
        }
        await view.ExecuteScriptAsync("TodaPreferences.dockTo('top')");
        for (int i=0; i<20 && TransparencyKey==SideKey; ++i) await Task.Delay(25);
        if (TransparencyKey==SideKey) throw new InvalidOperationException("Side transparency remained on top");
        Console.WriteLine("PASS 64px side portraits and separate window colour key");
        Console.WriteLine("PASS native window, WebView2, local service, Codex consent and edge panel");
        exitCode = 0;
        Close();
    }
}
