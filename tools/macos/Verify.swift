#if VERIFY
import AppKit
import WebKit

extension TodaLauncher {
    func verifySurface() async {
        defer { NSApp.terminate(nil) }
        func pause(_ ms:UInt64) async {try? await Task.sleep(nanoseconds: ms * 1_000_000)}
        func js(_ s:String) async -> String {
            do {return try await web.evaluateJavaScript(s) as? String ?? ""}
            catch {return String(describing:error)}
        }
        func report(_ name:String) async {
            let state=await js("""
                JSON.stringify([document.hidden,progress,target,frame,document.activeElement?.id,document.getElementById('connections').open,
                  getComputedStyle(document.getElementById('desktopScene')).backgroundImage,
                  getComputedStyle(document.getElementById('desktopScene')).zoom,
                  document.getElementById('installedVersion').textContent])
                """)
            print(name,state,window.frame,wide,prompt)
            if ["collapsed","setup","home"].contains(name) {
                let config=WKSnapshotConfiguration()
                config.rect=NSRect(x:-web.frame.minX,y:screenRect.height+web.frame.minY-window.frame.height,width:window.frame.width,height:window.frame.height)
                config.afterScreenUpdates=false
                if let shot=try? await web.takeSnapshot(configuration:config), let t=shot.tiffRepresentation,let png=NSBitmapImageRep(data:t)?.representation(using:.png,properties:[:]) {
                    try? png.write(to:Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent(name+".png"))
                }
            }
        }
        func hover() {
            guard let r=hits.last else {return}
            let p=NSPoint(x:r.midX,y:r.midY)
            pointer(p,at:0);pointer(p,at:0.2)
        }
        func leave() {
            let p=NSPoint(x:screenRect.maxX-50,y:screenRect.maxY-150)
            pointer(p,at:1);pointer(p,at:1.5)
        }
        await pause(1600)
        await report("collapsed")
        guard !wide,!hits.isEmpty,window.frame.height==CGFloat(screenArgs[0]),
              window.frame.width<CGFloat(420+screenArgs[1]),window.frame.maxX<=screenRect.minX+1,!window.isOpaque,
              window.styleMask.contains(.nonactivatingPanel),NSApp.activationPolicy() == .accessory else{return}
        for gap in [206,0,screenArgs[1]] {
            call("screen(\(screenArgs[0]),\(gap),\(screenArgs[2]))")
            await pause(250)
            let ok=await js("""
                (() => {
                  const idle=document.getElementById('todaIdle').getBoundingClientRect();
                  const token=document.getElementById('meterRegion').getBoundingClientRect();
                  const mid=innerWidth/2;
                  const gap=\(gap);
                  return String(idle.width>0 && token.width>0 && (gap
                    ? idle.right<=mid-gap/2+1 && token.left>=mid+gap/2-1
                    : idle.left<mid && token.right>mid && token.left-idle.right<12));
                })()
                """)
            print("cutout",gap,ok)
            guard ok=="true" else{return}
        }
        hover();await pause(420)
        await report("setup")
        guard wide,prompt,window.frame.width==630 else{return}
        leave();await pause(450)
        guard !wide else{return}
        hover();await pause(340)
        _=await js("document.getElementById('connections').close()")
        await pause(850)
        await report("home")
        guard wide,!prompt,window.frame.width==630 else{return}
        leave();await pause(900)
        await report("fold")
        guard !wide else{return}
        for position in ["right","left","bottom","top"] {
            _=await js("""
            {const node=document.getElementById('notch');
             if('\(position)'==='top')delete node.dataset.dock;else node.dataset.dock='\(position)';
             TodaPreferences.state.position='\(position)';window.dispatchEvent(new Event('toda:dock'));} void 0
            """)
            await pause(250)
            await report(position)
            guard edge==position,!wide,!hits.isEmpty else{return}
            let small=window.frame.size
            guard let start=hits.first else{return}
            switch position {
            case "right": guard start.maxX==screenRect.maxX else{return}
            case "left": guard start.minX==screenRect.minX else{return}
            case "bottom": guard start.minY==screenRect.minY+CGFloat(screenArgs[2]) else{return}
            default: guard start.maxY==screenRect.maxY else{return}
            }
            hover();await pause(790)
            guard wide,window.frame.width==630 else{return}
            leave();await pause(900)
            guard !wide,window.frame.size==small else{return}
        }
        guard let launch=hits.first else{return}
        let token=NSPoint(x:launch.maxX-12,y:launch.midY)
        pointer(token,at:10);pointer(token,at:10.2)
        await pause(300)
        guard !wide,hits.count>=3 else{return}
        _=await js("document.getElementById('meter').click()")
        await pause(780)
        guard wide else{return}
        leave();await pause(900)
        guard !wide else{return}
        print("PASS native surface")
    }
}
#endif
