import AppKit
// A small floating window that takes dropped text (the brief's line: what to do + its path) and prints it, then quits after 60 s.
final class Target: NSView {
    override init(frame: NSRect) { super.init(frame: frame); registerForDraggedTypes([.string]) }
    required init?(coder: NSCoder) { fatalError() }
    override func draw(_ r: NSRect) { NSColor.systemGreen.setFill(); r.fill() }
    override func draggingEntered(_ s: NSDraggingInfo) -> NSDragOperation { print("ENTERED"); fflush(stdout); return .copy }
    override func performDragOperation(_ s: NSDraggingInfo) -> Bool {
        let lines = s.draggingPasteboard.readObjects(forClasses: [NSString.self], options: nil) as? [String] ?? []
        for l in lines { print("DROP:", l) }
        fflush(stdout); return !lines.isEmpty
    }
}
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let w = NSWindow(contentRect: NSRect(x: 20, y: (NSScreen.main?.frame.height ?? 900) - 260, width: 260, height: 160), styleMask: [.titled], backing: .buffered, defer: false)
w.title = "drop test"; w.level = .floating; w.contentView = Target(frame: NSRect(x: 0, y: 0, width: 260, height: 160)); w.orderFrontRegardless()
print("READY", NSScreen.main?.frame.width ?? 0, NSScreen.main?.frame.height ?? 0); fflush(stdout)
DispatchQueue.main.asyncAfter(deadline: .now() + 60) { exit(0) }
app.run()
