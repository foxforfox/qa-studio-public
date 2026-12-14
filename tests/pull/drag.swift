import CoreGraphics
import Foundation
// drag.swift x0 y0 x1 y1 : press at (x0,y0), drag to (x1,y1) in steps, release. Screen points, top-left origin.
let a = CommandLine.arguments.dropFirst().compactMap { Double($0) }
guard a.count == 4 else { print("usage"); exit(1) }
print("trusted:", CGPreflightPostEventAccess())
func post(_ type: CGEventType, _ x: Double, _ y: Double) {
    let e = CGEvent(mouseEventSource: CGEventSource(stateID: .hidSystemState), mouseType: type, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left)
    e?.post(tap: .cghidEventTap)
}
post(.mouseMoved, a[0], a[1]); usleep(200_000)
post(.leftMouseDown, a[0], a[1]); usleep(150_000)
for i in 1...30 {
    let t = Double(i) / 30
    post(.leftMouseDragged, a[0] + (a[2] - a[0]) * t, a[1] + (a[3] - a[1]) * t); usleep(40_000)
}
usleep(900_000)
post(.leftMouseUp, a[2], a[3])
print("done")
