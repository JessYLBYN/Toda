// Export only built-in Mac icons. No user files or windows are inspected.
import AppKit
let ws = NSWorkspace.shared
let dir = URL(fileURLWithPath: CommandLine.arguments[1])
let icons = ["finder":"/System/Library/CoreServices/Finder.app", "safari":"/Applications/Safari.app",
 "messages":"/System/Applications/Messages.app","mail":"/System/Applications/Mail.app",
 "photos":"/System/Applications/Photos.app","notes":"/System/Applications/Notes.app",
 "music":"/System/Applications/Music.app","settings":"/System/Applications/System Settings.app",
 "terminal":"/System/Applications/Utilities/Terminal.app", "store":"/System/Applications/App Store.app"]
func save(_ image:NSImage,_ name:String) throws {
 let size=128
 let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:size,pixelsHigh:size,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
 NSGraphicsContext.saveGraphicsState()
 NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:rep)
 NSGraphicsContext.current?.imageInterpolation = .high
 image.draw(in:NSRect(x:0,y:0,width:size,height:size))
 NSGraphicsContext.restoreGraphicsState()
 try rep.representation(using:.png,properties:[:])!.write(to:dir.appendingPathComponent(name+".png"))
}
for (name,path) in icons {
 let resolved=URL(fileURLWithPath:path).resolvingSymlinksInPath().path
 try save(ws.icon(forFile:resolved),name)
}
for (name,file) in ["folder":"GenericFolderIcon","trash":"TrashIcon"] {
 let path="/System/Library/CoreServices/CoreTypes.bundle/Contents/Resources/"+file+".icns"
 try save(NSImage(contentsOfFile:path)!,name)
}
