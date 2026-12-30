import AppKit
import WebKit

// The window server only owns the visible part of the menu, never a desktop-sized overlay.
final class EdgePanel:NSPanel {
    override var canBecomeKey:Bool { true }
    override var canBecomeMain:Bool { false }
    override func constrainFrameRect(_ frameRect:NSRect,to screen:NSScreen?)->NSRect { frameRect }
    var context: NSMenu?
    override func sendEvent(_ event:NSEvent){
        if event.type == .rightMouseDown || (event.type == .leftMouseDown && event.modifierFlags.contains(.control)),
           let context=context, let view=contentView {
            NSMenu.popUpContextMenu(context, with:event, for:view)
            return
        }
        #if !VERIFY
        if event.type == .leftMouseDown {makeKey()}
        #endif
        super.sendEvent(event)
    }
}
final class SurfaceView:WKWebView {
    override func acceptsFirstMouse(for event:NSEvent?)->Bool { true }
    // WKWebView implements NSTextInputClient at runtime. Report the real
    // status-bar panel level so input methods can place candidates above it.
    @objc func windowLevel() -> Int {
        window?.level.rawValue ?? NSWindow.Level.normal.rawValue
    }
}

@MainActor final class TodaLauncher:NSObject,NSApplicationDelegate,WKUIDelegate,WKNavigationDelegate,WKDownloadDelegate,WKScriptMessageHandler {
    let server=Process()
    var pageURL:URL?
    var quitting=false
    let window=EdgePanel(contentRect:.zero,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
    let canvas=NSView(frame:.zero)
    let web=SurfaceView(frame:.zero)
    var screenRect=CGRect.zero
    var hits=[CGRect]()
    var wide=false, prompt=false, edge="top"
    var moving=false,dragging=false,tracking=false
    var timer:Timer?
    var inside=false, anchored=false
    var topSuppressed=false
    var nextBarCheck=0.0
    var spaceChanged=false
    #if VERIFY
    var simulatedBarVisible=true
    #endif
    var enteredAt:Double?,leftAt:Double?
    var screenArgs:[Int]=[]
    let activity=MenuActivity()
    var activityEdges=[Int]()
    let settings=["toda.ui.v1","toda.panel.v1"]
    let bundle=Bundle.main.resourceURL!

    func menus(){
        let menu=NSMenu()
        let open=menu.addItem(withTitle:"打开 Toda",action:#selector(reveal),keyEquivalent:"")
        open.target=self
        if !AXIsProcessTrusted() {
            menu.addItem(withTitle:"识别菜单栏实时活动…",action:#selector(authorizeActivity),keyEquivalent:"").target=self
        }
        menu.addItem(.separator())
        menu.addItem(withTitle:"退出 Toda",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        window.context=menu
        let bar=NSMenu(), edit=NSMenu(title:"编辑")
        bar.addItem(withTitle:"编辑",action:nil,keyEquivalent:"").submenu=edit
        for (name,action,key) in [("撤销","undo:","z"),("重做","redo:","Z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            edit.addItem(withTitle:name,action:NSSelectorFromString(action),keyEquivalent:key)
        }
        NSApp.mainMenu=bar
    }
    @objc func authorizeActivity(){
        let prompt=kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String
        if AXIsProcessTrustedWithOptions([prompt:true] as CFDictionary) {activity.refresh()}
    }
    @objc func reveal(){
        guard !topSuppressed else{return}
        anchored=true
        call("openHome()")
    }
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool {
        reveal()
        return false
    }
    func call(_ code:String) {
        web.evaluateJavaScript("window.TodaSurface?."+code, completionHandler:nil)
    }
    func sendDisplay(){
        if pageURL != nil {call("screen(...\(screenArgs+activityEdges))")}
    }
    @objc func updateDisplay(){
        guard let display=NSScreen.screens.first else{return}
        nextBarCheck=0
        let f=display.frame, safe=display.safeAreaInsets
        let height=max(safe.top, f.maxY-display.visibleFrame.maxY)
        let bar=Int(height >= 22 && height <= 64 ? height : max(24,NSStatusBar.system.thickness))
        var gap=0
        if let l=display.auxiliaryTopLeftArea,let r=display.auxiliaryTopRightArea,l.width>0,r.width>0 {
            gap=max(0,Int(r.minX-l.maxX))
        }
        let bottom=Int(max(0,display.visibleFrame.minY-f.minY))
        screenRect=f
        screenArgs=[bar,gap,bottom>4 ? bottom+6 : 0]
        web.setFrameSize(f.size)
        sendDisplay()
        activity.refresh()
    }
    func installSurface() throws {
        let scripts=web.configuration.userContentController
        scripts.add(self,name:"toda")
        var prefs=[String:String]()
        #if !VERIFY
        for key in settings {prefs[key]=UserDefaults.standard.string(forKey:key)}
        #endif
        let encoded=String(decoding:try JSONEncoder().encode(prefs),as:UTF8.self)
        let boot="""
        window.todaScreen=\(screenArgs+activityEdges);
        try { for (const [key,value] of Object.entries(\(encoded))) localStorage.setItem(key,value) } catch {}
        """
        scripts.addUserScript(.init(source:boot,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        let css=try String(contentsOf:bundle.appendingPathComponent("Surface.css"),encoding:.utf8)
        let cssText=String(decoding:try JSONEncoder().encode(css),as:UTF8.self)
        let js=try String(contentsOf:bundle.appendingPathComponent("Surface.js"),encoding:.utf8)
        let style="document.head.appendChild(document.createElement('style')).textContent="+cssText+";\n"
        scripts.addUserScript(.init(source:style+js,injectionTime:.atDocumentEnd,forMainFrameOnly:true))
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage){
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.host=="127.0.0.1",
              message.frameInfo.request.url?.port==pageURL?.port,let state=message.body as? [String:Any] else{return}
        if state["launchHome"] as? Bool == true {reveal();return}
        if let prefs=state["prefs"] as? [String:String] {
            #if !VERIFY
            for key in settings {
                if let text=prefs[key],text.utf8.count<=4096 {UserDefaults.standard.set(text,forKey:key)}
            }
            #endif
            return
        }
        guard let rects=state["bounds"] as? [[Double]],let expanded=state["wide"] as? Bool,
              let position=state["edge"] as? String,["top","left","right","bottom"].contains(position) else{return}
        let f=screenRect
        var areas=[CGRect]()
        for r in rects where r.count==4 && r.allSatisfy({$0.isFinite}){
            let rect=CGRect(x:f.minX+r[0],y:f.maxY-r[3],width:r[2]-r[0],height:r[3]-r[1]).integral.intersection(f)
            if !rect.isEmpty {areas.append(rect)}
        }
        guard !areas.isEmpty else{return}
        var box=areas.reduce(CGRect.null){$0.union($1)}
        guard box.width<=1050,box.height<=max(740,f.height*0.85) else{return}
        hits=areas
        prompt=state["prompt"] as? Bool ?? false
        let inMotion=state["moving"] as? Bool == true
        if edge != position || moving != inMotion {
            nextBarCheck=0
            inside=false;leftAt=nil;enteredAt=nil
            // Don't immediately open the strip under a stationary pointer on drop.
            if moving && !inMotion {
                let hit=hitPoint(NSEvent.mouseLocation)
                inside=areas.contains{$0.contains(hit)}
                if expanded && !inside {leftAt=ProcessInfo.processInfo.systemUptime}
            }
        }
        // A click can open the panel between two pointer samples. Start
        // tracking its exit even if the cursor has already moved away.
        if position=="top",expanded,!wide,!inMotion,!anchored,!prompt {
            inside=true
            enteredAt=nil
            leftAt=nil
        }
        moving=inMotion
        dragging=moving && state["dragging"] as? Bool == true
        tracking=state["tracking"] as? Bool == true
        if moving {
            // Leave room for the next composited frame as the crop follows the strip.
            box=box.insetBy(dx:-48,dy:-48).intersection(f)
        }
        edge=position
        wide=expanded
        #if !VERIFY
        if let width=state["meterWidth"] as? CGFloat,width.isFinite,width>=0,width<=320 {
            activity.configure(top:position=="top" && width>0,width:width)
        }
        #endif
        // Keep the layout and CSS pixels fixed as the native crop grows or shrinks.
        var target=box
        #if VERIFY
        // Keep one barely visible pixel on the display so WebKit drives animation frames.
        target.origin.x = f.minX - target.width + 1
        window.alphaValue = 0.02
        window.ignoresMouseEvents = true
        #endif
        let origin=NSPoint(x:f.minX-box.minX,y:f.minY-box.minY)
        if window.frame != target || web.frame.origin != origin {
            NSAnimationContext.runAnimationGroup { context in
                context.duration=0
                window.setFrame(target,display:false)
                web.setFrameOrigin(origin)
                window.displayIfNeeded()
            }
        }
        syncVisibility(at:ProcessInfo.processInfo.systemUptime)
        if !topSuppressed && !window.isVisible {window.orderFrontRegardless()}
        if timer==nil {
            #if !VERIFY
            let t=Timer(timeInterval:1.0/30,repeats:true){ [weak self] _ in
                MainActor.assumeIsolated {self?.pointer(NSEvent.mouseLocation,at:ProcessInfo.processInfo.systemUptime)}
            }
            t.tolerance=0.006
            RunLoop.main.add(t,forMode:.common)
            timer=t
            #endif
        }
    }
    @objc func presentationChanged(){
        nextBarCheck=0
        spaceChanged=true
    }
    func syncVisibility(at now:Double){
        if edge != "top" || moving || tracking || window.attachedSheet != nil {
            setTopSuppressed(false)
            nextBarCheck=0
        }else if now>=nextBarCheck {
            #if VERIFY
            let visible=simulatedBarVisible,forced=false
            #else
            let options=NSApp.currentSystemPresentationOptions
            let forced=options.contains(.hideMenuBar)
            let auto=options.contains(.autoHideMenuBar) || options.contains(.fullScreen)
            let nearTop=NSEvent.mouseLocation.y >= screenRect.maxY-70
            // Sample independently of the pointer polling frequency. Recheck
            // quickly during reveal, auto-hide, and full-screen animations.
            let dynamic=auto || topSuppressed || spaceChanged ||
                (NSScreen.screens.first.map{screenRect.maxY-$0.visibleFrame.maxY<16} ?? false)
            nextBarCheck=now+(nearTop || spaceChanged ? 0.12 : dynamic ? 0.35 : 0.8)
            let visible = !forced && (TopMenuBar.sample(width:screenRect.width) ?? NSMenu.menuBarVisible())
            #endif
            // With auto-hide the bar can retract as the pointer moves down into
            // an explicitly opened panel. Let that interaction finish.
            let interacting=wide && !topSuppressed && !spaceChanged && !forced &&
                (window.isKeyWindow || (inside && !anchored))
            setTopSuppressed(!visible && !interacting)
            spaceChanged=false
        }
    }
    func setTopSuppressed(_ hide:Bool){
        guard topSuppressed != hide else{return}
        topSuppressed=hide
        inside=false
        enteredAt=nil
        leftAt=nil
        anchored=false
        if hide {
            // Remove the native hit region too. Layout updates must not bring
            // the panel back until the system menu is actually visible again.
            window.orderOut(nil)
            call("hide(true)")
        }else{
            if !window.isVisible {window.orderFrontRegardless()}
            activity.refresh()
        }
    }
    // CGRect excludes maxY. The topmost screen row is exactly maxY in
    // AppKit and y=0 in WebKit. Keep the original coordinates for events.
    func hitPoint(_ p:NSPoint)->NSPoint {
        p.y==screenRect.maxY ? NSPoint(x:p.x,y:p.y.nextDown) : p
    }
    func pointer(_ p:NSPoint,at now:Double){
        guard !hits.isEmpty, window.attachedSheet==nil else{return}
        syncVisibility(at:now)
        guard !topSuppressed else{return}
        if tracking {
            // The launcher is as narrow as 14pt. Track from mouse-down,
            // even when the first movement is already outside our window.
            let down=NSEvent.pressedMouseButtons & 1 != 0
            callPointer(x:p.x-screenRect.minX,y:screenRect.maxY-p.y,down:down)
            return
        }
        if moving {return}
        let hit=hitPoint(p)
        let over=hits.contains{$0.contains(hit)}
        let gap=window.frame.contains(hit) && !over
        #if !VERIFY
        if window.ignoresMouseEvents != gap {window.ignoresMouseEvents=gap}
        #endif
        if over {
            if !inside {enteredAt=now}
            anchored=false
            leftAt=nil
            if let t=enteredAt,now-t>=0.13 {
                enteredAt=nil
                if !wide {call("enter(\(p.x-screenRect.minX),\(screenRect.maxY-p.y))")}
            }
        }else{
            enteredAt=nil
            if inside {leftAt=now}
            #if VERIFY
            let released=true // An offscreen test never owns the user's mouse.
            #else
            let released=NSEvent.pressedMouseButtons==0
            #endif
            if !anchored,let t=leftAt,now-t>0.30,released {
                leftAt=nil
                call("hide()")
            }
        }
        inside=over
    }
    func callPointer(x:CGFloat,y:CGFloat,down:Bool){
        web.evaluateJavaScript("window.TodaDocking?.nativePointer(\(x),\(y),\(down))",completionHandler:nil)
    }
    func applicationDidFinishLaunching(_ note:Notification){
        menus()
        window.isOpaque=false
        window.backgroundColor = .clear
        window.hasShadow=false
        window.hidesOnDeactivate=false
        window.isMovable=false
        window.isReleasedWhenClosed=false
        window.acceptsMouseMovedEvents=true
        window.animationBehavior = .none
        window.level=NSWindow.Level(rawValue:NSWindow.Level.statusBar.rawValue+1)
        // All four launchers and the expanded panel share this window. Let
        // Mission Control hide and restore it without changing the dock state.
        window.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.transient,.ignoresCycle]
        window.contentView=canvas
        web.autoresizingMask=[]
        web.setValue(false,forKey:"drawsBackground")
        web.underPageBackgroundColor = .clear
        web.navigationDelegate=self
        web.uiDelegate=self
        canvas.addSubview(web)
        activity.changed={ [weak self] edges in
            self?.activityEdges=edges
            self?.sendDisplay()
        }
        updateDisplay()
        NotificationCenter.default.addObserver(self,selector:#selector(updateDisplay),name:NSApplication.didChangeScreenParametersNotification,object:nil)
        for name in [NSWorkspace.activeSpaceDidChangeNotification,NSWorkspace.didActivateApplicationNotification] {
            NSWorkspace.shared.notificationCenter.addObserver(self,selector:#selector(presentationChanged),name:name,object:nil)
        }
        do {try installSurface()}catch{return stop("无法加载菜单栏资源。")}
        startService()
    }
    func startService(){
        let dir=bundle.appendingPathComponent("Toda",isDirectory:true)
        let contents=bundle.deletingLastPathComponent()
        let python=contents.appendingPathComponent("Helpers/TodaService")
        let pipe=Pipe()
        server.executableURL=python
        server.arguments=["-P","-s","-S","-B","-u",bundle.appendingPathComponent("service.py").path]
        server.currentDirectoryURL=dir
        var env=ProcessInfo.processInfo.environment.filter{!$0.key.hasPrefix("PYTHON")}
        env["PATH"]="/opt/homebrew/bin:/usr/local/bin:"+(env["PATH"] ?? "/usr/bin:/bin:/usr/sbin:/sbin")
        env["PYTHONHOME"]=bundle.appendingPathComponent("Python").path
        env["PYTHONPATH"]=contents.appendingPathComponent("Frameworks").path
        let input=Pipe()
        var secret=env.removeValue(forKey:"TODA_KAON_API_KEY").map{Data($0.utf8)}
        #if !VERIFY
        if secret==nil && env["TODA_USAGE_DIR"]==nil {secret=SummaryKey.read()}
        #endif
        // A single bounded write fits in a fresh pipe. Close before launch,
        // so the service sees EOF even if it starts without a credential.
        if let value=secret, value.count<=264 {input.fileHandleForWriting.write(value)}
        input.fileHandleForWriting.closeFile()
        env["TODA_SUMMARY_PIPE"]="1"
        server.environment=env
        server.standardInput=input
        server.standardOutput=pipe
        server.standardError=FileHandle.nullDevice
        server.terminationHandler={ [weak self] _ in
            DispatchQueue.main.async{ self?.stop("本机服务已停止，请重新打开 Toda。") }
        }
        do {try server.run()} catch {return stop("无法启动内置服务，请重新安装 Toda。")}
        DispatchQueue.global().async { [weak self] in
            let line=String(decoding:pipe.fileHandleForReading.availableData,as:UTF8.self).trimmingCharacters(in:.whitespacesAndNewlines)
            DispatchQueue.main.async {
                guard let self,!self.quitting else{return}
                guard let url=URL(string:line), let port=url.port, (1024...65535).contains(port),
                      line=="http://127.0.0.1:\(port)/notch-preview.html" else{return self.stop("未获取到本机服务地址。")}
                self.pageURL=url
                self.web.load(URLRequest(url:url))
            }
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+20){ [weak self] in
            if self?.pageURL==nil {self?.stop("本机服务启动超时，请重新打开。")}
        }
    }
    func stop(_ message:String) {
        guard !quitting else{return}
        quitting=true
        #if VERIFY
        print("FAIL", message)
        #else
        let alert=NSAlert()
        alert.messageText="无法打开 Toda"
        alert.informativeText=message
        alert.runModal()
        #endif
        NSApp.terminate(nil)
    }
    func applicationWillTerminate(_ note: Notification) {
        quitting=true
        timer?.invalidate()
        activity.configure(top:false,width:0)
        if server.isRunning {server.terminate();server.waitUntilExit()}
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
        guard let url=action.request.url else{return decisionHandler(.cancel)}
        if action.shouldPerformDownload && url.scheme=="blob" {return decisionHandler(.download)}
        if url==pageURL {return decisionHandler(.allow)}
        if url.absoluteString.range(of:#"^https://github\.com/JessYLBYN/Toda/releases/download/v([0-9]+\.[0-9]+\.[0-9]+)/Toda-v\1-macOS\.pkg$"#,options:.regularExpression) != nil {
            NSWorkspace.shared.open(url)
        }
        decisionHandler(.cancel)
    }
    func webView(_ webView:WKWebView,navigationAction:WKNavigationAction,didBecome download:WKDownload){download.delegate=self}
    func download(_ download:WKDownload,decideDestinationUsing response:URLResponse,suggestedFilename:String,completionHandler:@escaping (URL?)->Void){
        let save=NSSavePanel()
        save.nameFieldStringValue=(suggestedFilename as NSString).lastPathComponent
        save.beginSheetModal(for:window){ result in completionHandler(result == .OK ? save.url : nil) }
    }
    func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping ([URL]?)->Void) {
        let open=NSOpenPanel()
        open.allowsMultipleSelection=parameters.allowsMultipleSelection
        open.canChooseDirectories=false
        open.beginSheetModal(for:window){ result in completionHandler(result == .OK ? open.urls : nil) }
    }
    func webView(_ webView:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error){
        if (error as NSError).code != NSURLErrorCancelled {stop("无法连接 Toda 本机服务。")}
    }

    func webViewWebContentProcessDidTerminate(_ webView:WKWebView){
        if !quitting {webView.reload()}
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!){
        sendDisplay()
        #if VERIFY
        Task { await self.verifySurface() }
        #endif
    }
}
@main enum Boot {
    @MainActor static func main(){
        #if !VERIFY
        if CommandLine.arguments.count==2, let status=SummaryKey.configure(CommandLine.arguments[1]) {
            exit(status)
        }
        #endif
        let app=NSApplication.shared
        let delegate=TodaLauncher()
        app.delegate=delegate
        app.setActivationPolicy(.accessory)
        withExtendedLifetime(delegate){app.run()}
    }
}
