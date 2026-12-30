import AppKit
import ApplicationServices

// visibleFrame can reserve the camera housing even when the menu bar has slid
// away. Inspect only the layer, opacity and bounds of the primary screen's bar.
enum TopMenuBar {
    static func isVisible(width:CGFloat,windows:[[String:Any]]) -> Bool {
        let level=Int(CGWindowLevelForKey(.mainMenuWindow))
        return windows.contains { row in
            guard row[kCGWindowLayer as String] as? Int == level,
                  (row[kCGWindowAlpha as String] as? CGFloat ?? 1)>0,
                  let b=row[kCGWindowBounds as String] as? [String:CGFloat],
                  let x=b["X"],let y=b["Y"],let w=b["Width"],let h=b["Height"]
            else{return false}
            // Quartz places the primary screen at (0,0) in logical points.
            return abs(x)<=1 && abs(y)<=1 && abs(w-width)<=2 && (16...80).contains(h)
        }
    }

    static func sample(width:CGFloat) -> Bool? {
        guard let rows=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],
                    kCGNullWindowID) as? [[String:Any]], !rows.isEmpty else{return nil}
        return isVisible(width:width,windows:rows)
    }
}

// The system may draw Live Activities inside the shared menu bar. They are
// not standalone CGWindows. Read only their role and geometry, never labels.
enum ActivityGeometry {
    static func read(pid:pid_t) -> [CGRect]? {
        let app=AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app,0.18)
        func attribute(_ el:AXUIElement,_ key:String) -> CFTypeRef? {
            var value:CFTypeRef?
            guard AXUIElementCopyAttributeValue(el,key as CFString,&value) == .success else{return nil}
            return value
        }
        guard let bar=attribute(app,kAXExtrasMenuBarAttribute),
              CFGetTypeID(bar)==AXUIElementGetTypeID(),
              let items=attribute(bar as! AXUIElement,kAXChildrenAttribute) as? [AXUIElement] else{return nil}
        var frames=[CGRect]()
        for item in items where attribute(item,kAXSubroleAttribute) as? String == "AXLiveActivity" {
            var origin=CGPoint.zero,size=CGSize.zero
            guard let pos=attribute(item,kAXPositionAttribute),let dim=attribute(item,kAXSizeAttribute),
                  CFGetTypeID(pos)==AXValueGetTypeID(),CFGetTypeID(dim)==AXValueGetTypeID(),
                  AXValueGetValue(pos as! AXValue,.cgPoint,&origin),
                  AXValueGetValue(dim as! AXValue,.cgSize,&size) else{return nil}
            frames.append(CGRect(origin:origin,size:size))
        }
        return frames
    }

    // AX coordinates start at the top left of the primary display.
    static func group(_ frames:[CGRect],width:CGFloat,bar:CGFloat) -> CGRect? {
        let valid=frames.filter{$0.minY >= -1 && $0.midY<bar && $0.height>0 && $0.height<=bar+2 &&
            $0.minX>=0 && $0.maxX<=width && $0.width>=12}
        let box=valid.reduce(CGRect.null){$0.union($1)}
        return box.isEmpty ? nil : box
    }
}

@MainActor final class MenuActivity {
    private var item:NSStatusItem?
    private var timer:Timer?
    private var pending=false, enabled=false
    private var meterWidth:CGFloat=0
    private var previous=[Int]()
    private var missed=0
    var changed:(([Int])->Void)?

    func configure(top:Bool,width:CGFloat){
        guard enabled != top || (top && width != meterWidth) else{return}
        enabled=top
        timer?.invalidate()
        guard top else{clear();return}
        meterWidth=width
        let poll=Timer(timeInterval:1.2,repeats:true){[weak self] _ in
            MainActor.assumeIsolated {self?.refresh()}
        }
        poll.tolerance=0.25
        RunLoop.main.add(poll,forMode:.common)
        timer=poll
        refresh()
    }

    private func publish(_ edges:[Int]){
        guard edges != previous else{return}
        previous=edges
        changed?(edges)
    }
    private func clear(){
        if let item {NSStatusBar.system.removeStatusItem(item)}
        item=nil
        missed=0
        publish([])
    }

    func refresh(){
        guard enabled,!pending else{return}
        guard AXIsProcessTrusted(),
              let agent=NSRunningApplication.runningApplications(withBundleIdentifier:"com.apple.MenuBarAgent").first
        else{clear();return}
        let pid=agent.processIdentifier
        pending=true
        Task {
            let frames=await Task.detached(priority:.utility){ActivityGeometry.read(pid:pid)}.value
            pending=false
            guard enabled,let screen=NSScreen.screens.first else{return}
            guard let frames else{
                missed+=1
                if missed>=3 {clear()}
                return
            }
            missed=0
            let bar=max(NSStatusBar.system.thickness,screen.safeAreaInsets.top,screen.frame.maxY-screen.visibleFrame.maxY)
            guard let group=ActivityGeometry.group(frames,width:screen.frame.width,bar:bar) else{clear();return}
            place(group,on:screen)
        }
    }

    private func place(_ group:CGRect,on screen:NSScreen){
        // A real status item reserves space to the RIGHT of the system pill.
        // Its frame includes system padding. Never paint over neighbouring icons.
        if item==nil {
            let slot=NSStatusBar.system.statusItem(withLength:max(1,meterWidth-16))
            slot.button?.setAccessibilityLabel("Toda")
            item=slot
            resample()
            return
        }
        guard let item,let host=item.button?.window,host.isVisible,
              host.screen==screen,host.frame.width>0 else{publish([]);return}
        let slot=host.frame
        let delta=meterWidth-slot.width
        if abs(delta)>=1 && item.length+delta>0 {
            item.length+=delta
            resample()
            return
        }
        let left=Int(floor(group.minX))-8
        let right=Int(ceil(slot.minX-screen.frame.minX))
        guard left>=180,CGFloat(right)>=group.maxX,CGFloat(right)+meterWidth<=screen.frame.width,
              CGFloat(right-left)+meterWidth+180<=1050 else{publish([]);return}
        publish([left,right])
    }
    private func resample(){
        // NSStatusBar reflows the live activities when our slot changes.
        DispatchQueue.main.asyncAfter(deadline:.now()+0.28){[weak self] in self?.refresh()}
    }
}
