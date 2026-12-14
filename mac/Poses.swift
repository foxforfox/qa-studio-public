// QA Studio, the Mac side: which way the person in a photo faces (Apple Vision body pose).
// Split out of QAStudio.swift in the 2026-11-24 refactor; built together by build.sh.
import Cocoa
import CryptoKit
import Network
import QuickLookThumbnailing
import UniformTypeIdentifiers
import Vision
import WebKit

// Which way the person in a photo faces, read from the picture. Apple's body-pose reading (Vision) gives the shoulders and hips: shoulders the wrong way round = her back to
// the camera; shoulders narrow for the torso's height = a side; else the front; no hips = a close-up ("detail").
// Checked on S9000002: reference 0117/0118 front, 0119/0120 side, 0121/0122 back; ours 01 Front, 05 Posed front, 02 Side,
// 03 Back, 04 Detail close-up. "" when no person is found. Kept per path and file date while the app runs.
var poseCache: [String: (stamp: Double, angle: String)] = [:]
let poseLock = NSLock()
func poseAngle(_ path: String) -> String {
    let url = URL(fileURLWithPath: path), stamp = fileStamp(url)
    poseLock.lock()
    if let c = poseCache[path], c.stamp == stamp { poseLock.unlock(); return c.angle }
    poseLock.unlock()
    var angle = ""
    let small = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: 800,
                 kCGImageSourceCreateThumbnailWithTransform: true] as CFDictionary
    if let src = CGImageSourceCreateWithURL(url as CFURL, nil), let img = CGImageSourceCreateThumbnailAtIndex(src, 0, small) {
        let req = VNDetectHumanBodyPoseRequest()
        try? VNImageRequestHandler(cgImage: img, options: [:]).perform([req])
        if let pts = try? req.results?.first?.recognizedPoints(.all) {
            let w = Double(img.width), h = Double(img.height)
            func at(_ j: VNHumanBodyPoseObservation.JointName) -> CGPoint? {
                guard let p = pts[j], p.confidence >= 0.3 else { return nil }
                return CGPoint(x: p.location.x * w, y: p.location.y * h)
            }
            if let ls = at(.leftShoulder), let rs = at(.rightShoulder) {
                let hips = [at(.leftHip), at(.rightHip)].compactMap { $0 }
                if hips.isEmpty { angle = "detail" } else {
                    let hipY = hips.map { $0.y }.reduce(0, +) / Double(hips.count)
                    let torso = abs((ls.y + rs.y) / 2 - hipY), width = abs(ls.x - rs.x)
                    angle = ls.x < rs.x ? "back" : torso > 0 && width / torso < 0.55 ? "side" : "front"
                }
            }
        }
    }
    poseLock.lock(); poseCache[path] = (stamp, angle); poseLock.unlock()
    return angle
}
