#!/bin/sh
# Builds ~/Applications/QA Studio.app (not in iCloud: its file attributes block code signing).
# Re-run after editing mac/*.swift or web/, and once on each Mac.
set -e
cd "$(dirname "$0")"
mkdir -p "$HOME/Applications"
FINAL="$HOME/Applications/QA Studio.app"
# Built beside the old app and swapped in at the end: a compile error leaves the working app in place.
APP="$HOME/Applications/.QA Studio building.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
# The Mac side is mac/*.swift (one file per role since the 2026-11-24 refactor; mac/main.swift starts the app).
xcrun swiftc -O -swift-version 5 -o "$APP/Contents/MacOS/QA Studio" mac/*.swift
cp -R web "$APP/Contents/Resources/web"
# The app icon (icon/make_icon.py draws it: the deck's side-by-side drawing, reference dots beside our stripes).
cp icon/QAStudio.icns "$APP/Contents/Resources/QAStudio.icns"
cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>QA Studio</string>
  <key>CFBundleDisplayName</key><string>QA Studio</string>
  <key>CFBundleIdentifier</key><string>io.github.foxforfox.qastudio</string>
  <key>CFBundleExecutable</key><string>QA Studio</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleIconFile</key><string>QAStudio</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>CFBundleURLTypes</key><array><dict>
    <key>CFBundleURLName</key><string>io.github.foxforfox.qastudio.link</string>
    <key>CFBundleURLSchemes</key><array><string>qastudio</string></array>
  </dict></array>
  <key>NSAppleEventsUsageDescription</key><string>QA Studio asks Finder to save the comments you write, so they show in Get Info.</string>
</dict></plist>
PLIST
# Where this source is, so the app's Update builds from the same folder on any Mac (mac/Update.swift sourceDir).
/usr/libexec/PlistBuddy -c "Add :QASourceDir string $(pwd -P)" "$APP/Contents/Info.plist"
xattr -cr "$APP"
codesign --force --sign - "$APP"
rm -rf "$FINAL"
mv "$APP" "$FINAL"
# Tell macOS about the app again, so qastudio:// links (a SKU in a chat) open this copy.
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$FINAL" 2>/dev/null || true
echo "built $FINAL"
