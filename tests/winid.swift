// Lists the windows of one process: id, on screen, layer, width, height, x, y (top-left, screen points) (tests/capture.sh picks the test window).
import CoreGraphics
import Foundation
let pid = Int32(CommandLine.arguments[1])!
let list = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as! [[String: Any]]
for w in list where (w[kCGWindowOwnerPID as String] as? Int32) == pid {
  let b = w[kCGWindowBounds as String] as? [String: Any] ?? [:]
  print(w[kCGWindowNumber as String]!, w[kCGWindowIsOnscreen as String] ?? false, w[kCGWindowLayer as String]!, b["Width"]!, b["Height"]!, b["X"]!, b["Y"]!)
}
