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
        func snapshot() async -> NSBitmapImageRep? {
            let config=WKSnapshotConfiguration()
            config.rect=NSRect(x:-web.frame.minX,y:screenRect.height+web.frame.minY-window.frame.height,
                               width:window.frame.width,height:window.frame.height)
            config.afterScreenUpdates=false
            guard let shot=try? await web.takeSnapshot(configuration:config),
                  let data=shot.tiffRepresentation else{return nil}
            return NSBitmapImageRep(data:data)
        }
        func report(_ name:String) async {
            let state=await js("""
                JSON.stringify([document.hidden,progress,target,frame,document.activeElement?.id,document.getElementById('connections').open,
                  getComputedStyle(document.getElementById('desktopScene')).backgroundImage,
                  getComputedStyle(document.getElementById('desktopScene')).zoom,
                  document.getElementById('installedVersion').textContent])
                """)
            print(name,state,window.frame,wide,prompt)
            if ["collapsed","joined-idle","joined-working","activity","setup","home","left","right","bottom","drag","tokens","tokens-active"].contains(name),
               let png=await snapshot()?.representation(using:.png,properties:[:]) {
                try? png.write(to:Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent(name+".png"))
            }
        }
        func hover() {
            guard let r=hits.last else {return}
            let p=NSPoint(x:edge=="top" ? r.minX+5 : r.midX,y:r.midY)
            pointer(p,at:0);pointer(p,at:0.2)
        }
        func leave() {
            let p=NSPoint(x:screenRect.maxX-50,y:screenRect.maxY-150)
            pointer(p,at:1);pointer(p,at:1.5)
        }
        func idleLipVisible() async -> Bool {
            // Verify the painted taper and its slightly larger hover target.
            let result=await js("""
                (() => {
                  const pet=document.getElementById('pet'), r=pet.getBoundingClientRect();
                  return String(r.width===14 && r.height===64 &&
                      !pet.querySelector('img,canvas') &&
                      !document.getElementById('meterRegion').getClientRects().length &&
                      pet.contains(document.elementFromPoint(r.left+6,r.top+32)));
                })()
                """)
            guard result=="true",let image=await snapshot() else{return false}
            var visible=0
            for y in 0..<image.pixelsHigh {
                for x in 0..<image.pixelsWide {
                    if (image.colorAt(x:x,y:y)?.alphaComponent ?? 0)>0.5 {visible+=1}
                }
            }
            print("idle pixels",visible,image.pixelsWide*image.pixelsHigh)
            return visible>image.pixelsWide*image.pixelsHigh/3 && visible<image.pixelsWide*image.pixelsHigh*3/4
        }
        await pause(1600)
        if CommandLine.arguments.contains("--verify-returning") {
            let onHome = """
                String(!document.getElementById('connections').open &&
                       !document.getElementById('dropdown').inert &&
                       !document.getElementById('homePanel').hidden &&
                       document.getElementById('openHome').getAttribute('aria-pressed')==='true')
                """
            guard wide,!prompt,anchored,await js(onHome)=="true" else {
                await report("returning");return
            }
            _=await js("document.getElementById('openSettings').click()")
            call("hide(true)");await pause(600)
            guard !wide else{return}
            reveal();await pause(700)
            guard wide,!prompt,await js(onHome)=="true" else{return}
            // The verification service has its own temporary HOME and no real agent grants.
            _=await js("""
                void fetch('/tasks/active',{method:'POST',
                  headers:{'X-Notch-Chat':'1','Content-Type':'application/json'},
                  body:JSON.stringify({tasks:['Running','Completed','Completed'].map((status,i)=>({
                    id:'local-'+i, agentId:'fixture', title:'Sample '+i, model:'demo', status,
                    captainId:['01-curious','03-brave','09-exact'][i], startedAt:Date.now()-20000
                  }))})})
                """)
            for _ in 0..<50 {
                if await js("document.getElementById('completedCount').textContent")=="2" {break}
                await pause(80)
            }
            guard await js("""
                (() => {
                  const button=document.getElementById('completedToggle');
                  const list=document.getElementById('completedTasks');
                  const running=document.querySelector('#currentTasks .running-task');
                  if(!running || !list.hidden || button.hidden || list.children.length!==2 ||
                     running.getBoundingClientRect().bottom>button.getBoundingClientRect().top ||
                     list.querySelector('.task-heading span'))return 'false';
                  button.click();
                  if(!list.offsetHeight || button.getAttribute('aria-expanded')!=='true')return 'false';
                  button.click();
                  return String(!list.offsetHeight && button.getAttribute('aria-expanded')==='false' &&
                                document.querySelectorAll('#captainRail img').length===1);
                })()
                """)=="true" else{print("FAIL native completed group");return}
            print("PASS native completed group")
            print("PASS returning user launches and reopens on Home without setup")
            return
        }
        await report("collapsed")
        guard !wide,!hits.isEmpty,window.frame.height==CGFloat(screenArgs[0]),
              window.frame.width<CGFloat(420+screenArgs[1]),window.frame.maxX<=screenRect.minX+1,!window.isOpaque,
              window.styleMask.contains(.nonactivatingPanel),NSApp.activationPolicy() == .accessory else{return}
        for gap in [206,0,screenArgs[1]] {
            call("screen(\(screenArgs[0]),\(gap),\(screenArgs[2]))")
            await pause(250)
            let ok=await js("""
                (() => {
                  const trigger=document.getElementById('pet');
                  const strip=trigger.parentElement.getBoundingClientRect();
                  const digits=document.querySelectorAll('#meter .digit');
                  const left=digits[0].getBoundingClientRect().left;
                  const right=digits[digits.length-1].getBoundingClientRect().right;
                  const mid=innerWidth/2;
                  const gap=\(gap);
                  return String(!trigger.children.length && !document.getElementById('captainRail').children.length &&
                    getComputedStyle(trigger,'::before').content==='none' && (gap
                    ? left>=mid+gap/2-1
                    : Math.abs((left+right)/2-mid)<1 && Math.abs((strip.left+strip.right)/2-mid)<1));
                })()
                """)
            print("cutout",gap,ok)
            guard ok=="true" else{return}
        }
        call("screen(\(screenArgs[0]),0,\(screenArgs[2]))")
        _=await js("renderUsage({total:12345678,input:10000000,output:2345678},8765432,false)")
        await pause(180)
        guard await js("""
            String(el('outputCount').textContent==='8,765,432' && el('summaryCount').textContent==='8,765,432'
              && el('inputValue').textContent==='10,000,000' && el('totalValue').textContent==='12,345,678'
              && el('summaryPeriod').textContent===el('meterPeriod').textContent
              && ['meter','orderMeter'].every(id=>[...el(id).querySelectorAll('.digit:not(.unused)')]
                   .map(d=>d.firstChild.dataset.value).join('')==='8765432'))
            """)=="true" else{print("FAIL rolling output vs daily total");return}
        print("PASS native rolling output on strip, layout preview and Home, daily input and total on Home")
        await report("joined-idle")
        let emptySize=window.frame.size
        _=await js("window.dispatchEvent(new CustomEvent('notch:tasks',{detail:notchCaptains.demo()}))")
        await pause(360)
        await report("joined-working")
        guard await js("""
            (() => {
              const rail=document.getElementById('captainRail').getBoundingClientRect();
              const face=document.querySelector('#captainRail img').getBoundingClientRect();
              const island=document.getElementById('pet').parentElement.getBoundingClientRect();
              const digit=document.querySelector('#meter .digit').getBoundingClientRect();
              return String(rail.width>0 && Math.abs(rail.right-island.left)<1 &&
                face.width===face.height && face.top===rail.top+1 && face.bottom===rail.bottom-1 &&
                digit.left-rail.right<=9 && Math.abs(rail.left+island.right-innerWidth)<2 &&
                getComputedStyle(document.getElementById('pet'),'::before').content==='none');
            })()
            """)=="true" else{print("FAIL joined strip");return}
        _=await js("window.dispatchEvent(new CustomEvent('notch:tasks',{detail:[]}))")
        await pause(230)
        guard window.frame.size==emptySize,hits.count==1 else{return}
        print("PASS joined idle, active and completion")
        let pillX=Int(screenRect.width/2)-16
        let pill=CGRect(x:pillX+8,y:3,width:49,height:24)
        guard ActivityGeometry.group([pill,CGRect(x:44,y:90,width:64,height:22)],width:screenRect.width,bar:30)==pill,
              ActivityGeometry.group([],width:screenRect.width,bar:30)==nil else{return}
        call("screen(30,206,0,\(pillX),\(pillX+65))")
        _=await js("window.dispatchEvent(new CustomEvent('notch:tasks',{detail:notchCaptains.demo()}))")
        await pause(280)
        await report("activity")
        let startX=screenRect.minX+CGFloat(pillX)
        guard hits.count==2,hits[0].maxX==startX,hits[1].minX==startX+65,
              hits[1].width<=126 else{print("FAIL activity placement",hits);return}
        _=await js("window.dispatchEvent(new CustomEvent('notch:tasks',{detail:[]}))")
        await pause(210)
        guard hits.count==1,hits[0].minX==startX+65 else{return}
        call("screen(30,206,0)")
        await pause(200)
        guard hits.count==1,hits[0].minX==screenRect.midX-103 else{return}
        call("screen(30,0,0)")
        await pause(200)
        guard hits.count==1,abs(hits[0].midX-screenRect.midX)<1 else{return}
        print("PASS live activity, notch and flat fallback")
        call("screen(\(screenArgs[0]),\(screenArgs[1]),\(screenArgs[2]))")
        await pause(180)
        hover();await pause(420)
        await report("setup")
        guard wide,prompt,window.frame.width==630 else{return}
        leave();await pause(450)
        guard !wide else{return}
        hover();await pause(340)
        _=await js("document.getElementById('connections').close()")
        await pause(850)
        _=await js("window.dispatchEvent(new CustomEvent('notch:tasks',{detail:notchCaptains.demo()}))")
        await pause(250)
        await report("home")
        guard wide,!prompt,window.frame.width==630 else{return}
        guard await js("""
            (() => {
              const row=document.querySelector('#runningTasks .running-task');
              const face=row.querySelector('.task-avatar img');
              const content=row.querySelector('.task-description');
              const model=row.querySelector('.task-runtime p');
              return String(face.complete && face.naturalWidth>0 && face.offsetWidth===40 &&
                face.src===document.querySelector('#captainRail img').src &&
                face.getBoundingClientRect().right<content.getBoundingClientRect().left &&
                content.querySelector('strong').textContent===notchCaptains.demo()[0].title &&
                model.textContent===notchCaptains.demo()[0].model && row.querySelector('.task-runtime strong').textContent.length>0);
            })()
            """)=="true" else{print("FAIL task avatar or metadata");return}
        print("PASS top insets and working captain with task details")
        guard window.makeFirstResponder(web) else{print("FAIL chat first responder");return}
        guard await js("""
            (() => {
              document.querySelector('#chatMembers [data-thread]').click();
              const input=el('chatInput');
              input.focus();
              input.addEventListener('compositionstart',()=>input.dataset.composing='yes',{once:true});
              input.addEventListener('compositionend',()=>input.dataset.composing='no',{once:true});
              return String(document.activeElement===input && !el('dropdown').inert);
            })()
            """)=="true" else{print("FAIL chat focus during composition");return}
        await pause(120)
        guard let client=web.inputContext?.client, client.windowLevel?()==window.level.rawValue,
              window.level.rawValue>NSWindow.Level.floating.rawValue else{
            print("FAIL chat input window level");return
        }
        // Simulate an IME without switching the user's keyboard or making the window key.
        let selection=NSRange(location:NSNotFound,length:0)
        client.setMarkedText("nihao",selectedRange:NSRange(location:5,length:0),replacementRange:selection)
        await pause(100)
        guard await js("""
            (() => {
              const input=el('chatInput');
              input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',isComposing:true,bubbles:true}));
              return String(input.value==='nihao' && input.dataset.composing==='yes' && !el('dropdown').inert);
            })()
            """)=="true" else{print("FAIL chat marked text or IME Escape");return}
        client.insertText("你好",replacementRange:selection)
        await pause(100)
        guard await js("String(el('chatInput').value==='你好' && el('chatInput').dataset.composing==='no')")=="true"
            else{print("FAIL chat IME commit");return}
        print("PASS native chat input reports panel level, preserves IME Escape and commits Chinese")
        _=await js("el('chatInput').value='';el('chatInput').blur();el('openHome').click()")
        _=await js("window.dispatchEvent(new CustomEvent('notch:tasks',{detail:[]}))")
        leave();await pause(900)
        await report("fold")
        guard !wide else{return}
        func bar(_ x:CGFloat,_ y:CGFloat,_ opacity:CGFloat=1)->[String:Any] {
            [kCGWindowLayer as String:Int(CGWindowLevelForKey(.mainMenuWindow)),
             kCGWindowAlpha as String:opacity,
             kCGWindowBounds as String:["X":x,"Y":y,"Width":screenRect.width,"Height":CGFloat(30)]]
        }
        guard TopMenuBar.isVisible(width:screenRect.width,windows:[bar(0,0)]),
              !TopMenuBar.isVisible(width:screenRect.width,windows:[bar(0,-29),bar(screenRect.width,0),bar(0,0,0)])
        else{print("FAIL menu bar geometry");return}
        func setBar(_ visible:Bool){
            simulatedBarVisible=visible
            presentationChanged()
            syncVisibility(at:ProcessInfo.processInfo.systemUptime)
        }
        setBar(false)
        hover()
        await pause(200)
        guard topSuppressed,!window.isVisible,!inside,!wide else{print("FAIL hidden top hit targets");return}
        setBar(true)
        guard !topSuppressed,window.isVisible,!wide else{print("FAIL restored top");return}
        print("PASS full-screen menu hides native panel and hit regions, then restores the strip")
        func hidesInMissionControl() -> Bool {
            let behavior=window.collectionBehavior
            return behavior.contains([.transient,.canJoinAllSpaces,.fullScreenAuxiliary,.ignoresCycle])
                && !behavior.contains(.stationary)
        }
        call("screen(\(screenArgs[0]),0,\(screenArgs[2]))")
        for position in ["right","left","bottom","top"] {
            _=await js("""
            {const node=document.getElementById('notch');
             if('\(position)'==='top')delete node.dataset.dock;else node.dataset.dock='\(position)';
             TodaPreferences.state.position='\(position)';window.dispatchEvent(new Event('toda:dock'));} void 0
            """)
            await pause(480)
            await report(position)
            guard edge==position,!wide,!hits.isEmpty,hidesInMissionControl() else{return}
            if position != "top" {
                setBar(false)
                guard !topSuppressed,window.isVisible else{print("FAIL other edge suppressed",position);return}
                setBar(true)
            }
            let small=window.frame.size
            guard let start=hits.first else{return}
            switch position {
            case "right": guard start.maxX==screenRect.maxX else{return}
            case "left": guard start.minX==screenRect.minX else{return}
            case "bottom": guard start.minY==screenRect.minY+CGFloat(screenArgs[2]) else{return}
            default: guard start.maxY==screenRect.maxY else{return}
            }
            if position=="bottom" {
                guard await js("String(document.getElementById('meterRegion').offsetWidth>80 && !document.querySelector('#pet img'))")=="true" else{return}
            }
            let side=position=="right" || position=="left"
            if side {
                guard await idleLipVisible() else {print("FAIL idle launcher",position);return}
            }
            _=await js("window.dispatchEvent(new CustomEvent('notch:tasks',{detail:notchCaptains.demo()}))")
            await pause(220)
            guard hits.count==2,let face=hits.first else{print("FAIL separate targets",position,hits);return}
            if side {
                guard face.width==40, (64...65).contains(face.height),
                      await js("""
                        (() => {
                          const rail=el('captainRail'),r=rail.getBoundingClientRect();
                          const h=rail.querySelector('img').getBoundingClientRect();
                          return String(h.width===64 && h.height===64 &&
                            (r.left===0 ? h.right===32 : h.left===innerWidth-32));
                        })()
                        """)=="true",let image=await snapshot() else{print("FAIL side size",position,hits);return}
                // Sample the first portrait only. The separate handle below it stays dark.
                let rows=image.pixelsHigh*60/128
                var painted=0
                for y in 0..<rows {
                    for x in 0..<image.pixelsWide {
                        if (image.colorAt(x:x,y:y)?.alphaComponent ?? 0)>0.5 {painted+=1}
                    }
                }
                let coverage=Double(painted)/Double(rows*image.pixelsWide)
                guard coverage>0.05,coverage<0.82 else{print("FAIL side transparency",position,coverage);return}
                print("PASS transparent 64pt captain",position,coverage)
            }
            if position=="bottom" {
                guard await js("""
                    (() => {
                      const rail=el('captainRail'),meter=el('meterRegion').parentElement;
                      const r=rail.getBoundingClientRect(),m=meter.getBoundingClientRect();
                      const h=rail.querySelector('img').getBoundingClientRect();
                      return String(r.left===Math.max(28,r.height) && r.right===m.left &&
                        r.top===m.top && r.height===m.height && h.width===r.height-2 &&
                        h.top===r.top+1 && h.bottom===r.bottom-1 && h.left>=r.left && h.right<=r.right &&
                        getComputedStyle(rail).backgroundColor===getComputedStyle(meter).backgroundColor &&
                        getComputedStyle(rail).backgroundColor!=='rgba(0, 0, 0, 0)');
                    })()
                    """)=="true" else{print("FAIL joined bottom strip",hits);return}
                print("PASS full bottom captain in joined strip")
            }
            let head=NSPoint(x:face.midX,y:face.midY)
            pointer(head,at:0);pointer(head,at:0.2)
            await pause(320)
            guard !wide,hits.count==3,let detail=hits.last,
                  await js("""
                    (() => {
                     const tip=el('captainPeek'),r=tip.getBoundingClientRect();
                     return String(!tip.hidden && el('usageBubble').hidden &&
                       tip.querySelector('img').offsetWidth===3*el('captainRail').querySelector('img').offsetWidth &&
                       r.left>=\(detail.minX-screenRect.minX) && r.right<=\(detail.maxX-screenRect.minX) &&
                       r.top>=\(screenRect.maxY-detail.maxY) && r.bottom<=\(screenRect.maxY-detail.minY));
                    })()
                    """)=="true" else{print("FAIL native task tip",position,wide,hits);return}
            print("PASS native task tip",position)
            leave();await pause(160)
            if !side {
                hover();await pause(630)
                guard !wide,hits.count==3,let tip=hits.last,let counter=hits.dropLast().last,
                      position=="bottom" ? tip.minY>=counter.maxY-1 : tip.maxY<=counter.minY+1,
                      await js("""
                        (() => {
                          const bubble=el('usageBubble'),r=bubble.getBoundingClientRect();
                          return String(!bubble.hidden && el('captainPeek').hidden &&
                            bubble.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)));
                        })()
                        """)=="true"
                    else{print("FAIL native horizontal usage hover",position,hits);return}
                leave();await pause(160)
            }
            _=await js("window.dispatchEvent(new CustomEvent('notch:tasks',{detail:[]}))")
            await pause(580)
            if side {
                guard await idleLipVisible() else {print("FAIL after last task",position);return}
                print("PASS idle launcher before and after last task",position)
                hover()
            }else{
                hover();await pause(230)
                guard !wide else{print("FAIL premature open",position);return}
                _=await js("document.getElementById('meter').click()")
            }
            await pause(790)
            guard wide,window.frame.width==630,hidesInMissionControl() else{print("FAIL open",position,hits);return}
            leave();await pause(900)
            guard !wide,window.frame.size==small else{print("FAIL close",position,hits);return}
            if position=="right" || position=="left" {
                guard await idleLipVisible() else{return}
            }
        }
        print("PASS Mission Control window behavior on all four edges, collapsed and expanded")
        for active in [true,false] {
            let gap=active ? 0 : 206
            call("screen(\(screenArgs[0]),\(gap),\(screenArgs[2]))")
            _=await js("window.dispatchEvent(new CustomEvent('notch:tasks',{detail:\(active ? "notchCaptains.demo()" : "[]")}))")
            await pause(240)
            guard let launch=hits.last else{return}
            let token=NSPoint(x:launch.maxX-12,y:launch.midY)
            pointer(token,at:10);pointer(token,at:10.2)
            await pause(710)
            await report(active ? "tokens-active" : "tokens")
            guard !wide,hits.count==(active ? 3 : 2),let tip=hits.last else{return}
            let fits=await js("""
              (() => {
                const bubble=document.getElementById('usageBubble'),r=bubble.getBoundingClientRect();
                return String(!bubble.hidden && !frame && r.height>0 &&
                  r.left>=\(tip.minX-screenRect.minX) && r.right<=\(tip.maxX-screenRect.minX) &&
                  r.top>=\(screenRect.maxY-tip.maxY) && r.bottom<=\(screenRect.maxY-tip.minY) &&
                  r.bottom<=\(window.frame.height));
              })()
              """)
            guard fits=="true" else{print("FAIL native token bubble clipped",tip,window.frame.size);return}
            if active {
                leave();await pause(260)
                guard !wide,hits.count==2,window.frame.height==launch.height else{return}
            }
        }
        print("PASS full native token bubble with and without captains")
        // Send events to the off-screen panel without touching the system pointer.
        func mouse(_ kind:NSEvent.EventType, _ x:CGFloat, _ y:CGFloat) {
            let point=NSPoint(x:web.frame.minX+x,y:web.frame.maxY-y)
            if let event=NSEvent.mouseEvent(with:kind,location:point,modifierFlags:[],
                timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:window.windowNumber,
                context:nil,eventNumber:0,clickCount:1,pressure:1){window.sendEvent(event)}
        }
        func press(_ x:CGFloat,_ y:CGFloat) async -> Bool {
            // Move into the resized panel before pressing, like a real mouse.
            mouse(.mouseMoved,x,y)
            await pause(85)
            mouse(.leftMouseDown,x,y)
            for _ in 0..<30 {
                await pause(25)
                if tracking {return true}
            }
            let target=await js("JSON.stringify([document.elementFromPoint(\(x),\(y))?.id,window.hitTrace,TodaDocking.tracking])")
            print("FAIL native mouse-down",edge,x,y,target,wide,moving,window.frame,web.frame)
            return false
        }
        _=await js("""
            window.hitTrace=[];
            for (const type of ['pointerdown','pointercancel','pointerup','blur','lostpointercapture','mousedown','click','error']) {
              window.addEventListener(type,e=>hitTrace.push([type,e.target.id,e.clientX,e.clientY,e.isPrimary,e.message]),true);
            }
            """)
        let mid=screenRect.width/2
        // Move up through the counter and click the very first screen row.
        // A programmatic button.click() skips AppKit's boundary and leave timer.
        call("screen(30,0,0)")
        await pause(220)
        guard let counter=hits.first else{return}
        let topPoint=NSPoint(x:counter.midX,y:screenRect.maxY)
        let localX=topPoint.x-screenRect.minX
        pointer(NSPoint(x:topPoint.x,y:counter.midY),at:0)
        pointer(topPoint,at:0.1)
        guard await press(localX,0) else{return}
        mouse(.leftMouseUp,localX,0)
        await pause(150)
        // Window resizing can report both events while the physical pointer
        // remains in the strip. Reproduce them even on a quiet test machine.
        _=await js("""
            el('notch').dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse',clientX:5,clientY:700}));
            window.dispatchEvent(new Event('blur'));
            """)
        pointer(topPoint,at:0.6)
        await pause(630)
        let openAtTop=await js("""
            String(!el('dropdown').inert && el('notch').contains(document.elementFromPoint(\(localX),0)))
            """)
        guard wide,inside,leftAt==nil,openAtTop=="true" else{
            let detail=await js("JSON.stringify([target,frame,el('dropdown').inert,document.elementFromPoint(\(localX),0)?.id,window.hitTrace])")
            print("FAIL top edge click",wide,inside,leftAt as Any,hits,openAtTop,detail);return
        }
        leave();await pause(900)
        guard !wide else{print("FAIL top edge dismissal");return}
        print("PASS native top edge click, dwell and leave")
        call("screen(\(screenArgs[0]),\(screenArgs[1]),\(screenArgs[2]))")
        await pause(220)
        // Exercise the host's out-of-window drag release path.
        call("show()");await pause(800)
        guard await press(mid,CGFloat(screenArgs[0])+7) else{return}
        mouse(.leftMouseDragged,mid+80,130)
        await pause(350)
        await report("drag")
        guard moving,dragging else {print("FAIL native drag start");return}
        callPointer(x:2,y:screenRect.height/2,down:true)
        for _ in 0..<24 {
            await pause(25)
            if moving,hits.first?.minX==screenRect.minX {break}
        }
        guard moving,hits.first?.minX==screenRect.minX else{print("FAIL native drag travel",moving,hits);return}
        callPointer(x:2,y:screenRect.height/2,down:false)
        await pause(60)
        mouse(.leftMouseUp,2,screenRect.height/2)
        await pause(700)
        guard edge=="left",!moving,!wide,await idleLipVisible() else {print("FAIL native drop",edge,moving,wide);return}
        print("PASS native drag and snap")
        _=await js("""
          window.dispatchEvent(new CustomEvent('notch:tasks',{detail:['01-curious','03-brave','09-exact'].map(
            (captainId,i)=>({...notchCaptains.demo()[0],captainId,id:'test-'+i,modifiedFileCount:i+1}))}))
          """)
        call("show()")
        // Wait for WebKit to finish expanding the panel and expose its grip
        // before sending a native mouse-down into the offscreen window.
        var ready=false
        for _ in 0..<32 {
            await pause(60)
            if wide,let panel=hits.first,
               await js("String(!frame && document.elementFromPoint(\(panel.width/2),\(screenRect.maxY-panel.maxY+7))?.id==='dockGrip')")=="true" {
                ready=true
                break
            }
        }
        guard ready,let panel=hits.first else{print("FAIL task panel",wide,hits);return}
        guard await press(panel.width/2,screenRect.maxY-panel.maxY+7) else{return}
        mouse(.leftMouseDragged,panel.width/2+60,screenRect.height/2)
        // In the running app the native timer also samples held-button moves.
        // This off-screen window does not poll the real system mouse.
        await pause(90)
        callPointer(x:panel.width/2+60,y:screenRect.height/2,down:true)
        await pause(350)
        let activeHeads=await js("String(document.querySelectorAll('#dockFlight .dock-passenger').length)")
        guard moving,dragging,activeHeads=="3" else{
            let debug=await js("JSON.stringify([el('captainRail').childElementCount,el('dropdown').inert,el('dockGrip').getBoundingClientRect(),document.hidden])")
            print("FAIL active drag",moving,dragging,activeHeads,debug);return
        }
        callPointer(x:screenRect.width-3,y:screenRect.height/2,down:false)
        await pause(90)
        mouse(.leftMouseUp,screenRect.width-3,screenRect.height/2)
        await pause(710)
        guard edge=="right",!wide,!moving,let rail=hits.first,rail.maxX==screenRect.maxX,
              rail.width==40,(192...193).contains(rail.height) else{print("FAIL native task drop",edge,wide,moving,hits);return}
        print("PASS native working captains")
        _=await js("""
          TodaPreferences.state.skin='furfur';
          window.dispatchEvent(new CustomEvent('notch:tasks',{detail:['04-decisive','30-awkward'].map(
            (captainId,i)=>({...notchCaptains.demo()[0],captainId,id:'fur-'+i,startedAt:Date.now()+i}))}))
          """)
        await pause(420)
        guard await js("""
            (() => {
              const faces=[...document.querySelectorAll('#chatMembers img')];
              const heads=document.querySelectorAll('#captainRail img');
              return String(heads.length===2 && faces.length===13 && faces.every(img=>img.naturalWidth && img.src.includes('/furfur-motion-01/')) &&
                new Set(faces.map(img=>img.src.split('/').at(-2))).size===13 &&
                [4,30].every((n,i)=>heads[i]?.src===document.querySelector('[data-thread="Captain-'+n+'"] img')?.src));
            })()
            """)=="true" else{print("FAIL native Furfur chat");return}
        print("PASS native Furfur chat")
        // Start on the exposed half of a real captain, with no panel or grip.
        // Simulate a fast flick whose first movement misses the cropped view.
        guard !wide,edge=="right" else{return}
        let x=screenRect.width-7,y=screenRect.height/2-14
        guard await press(x,y) else{return}
        await pause(200)
        guard tracking,!moving,!wide else{print("FAIL right press",tracking,moving,wide);return}
        callPointer(x:mid,y:4,down:false)
        await pause(90)
        mouse(.leftMouseUp,mid,4)
        await pause(930)
        guard !tracking,!moving,!wide,edge=="top",hits.count==2 else{
            print("FAIL fast launcher drop",tracking,moving,wide,edge,hits);return
        }
        let first=hits[0]
        guard await press(first.maxX-screenRect.minX-15,first.height/2) else{return}
        mouse(.leftMouseDragged,mid,150)
        await pause(350)
        guard moving,dragging,tracking else{print("FAIL top drag",moving,dragging,tracking);return}
        callPointer(x:mid,y:screenRect.height-2,down:false)
        await pause(90)
        mouse(.leftMouseUp,mid,screenRect.height-2)
        await pause(750)
        guard edge=="bottom",!moving,!tracking,!wide else{print("FAIL bottom drop",edge,moving,tracking,wide);return}
        print("PASS native direct launcher drags and fast outside release")
        print("PASS native surface")
    }
}
#endif
