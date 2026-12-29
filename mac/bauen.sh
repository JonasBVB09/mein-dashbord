#!/bin/bash
# Baut mac/build/Dashboard-Helfer.app und das Testprogramm. Braucht macOS mit Xcode-Werkzeugen.
set -euo pipefail
cd "$(dirname "$0")"; rm -rf build; mkdir -p build/Icon.iconset
A=build/Dashboard-Helfer.app/Contents; mkdir -p $A/MacOS $A/Resources
swiftc -O -swift-version 5 -target arm64-apple-macos14.0 Quellen/*.swift -o $A/MacOS/Dashboard-Helfer
swiftc -swift-version 5 -D TESTLAUF -target "$(uname -m)-apple-macos14.0" Quellen/*.swift test/Testlauf.swift -o build/testlauf
cp Info.plist $A/; cp Skripte/*.js ../health/health.js $A/Resources/
for s in 16 32 128 256; do sips -z $s $s ../icons/512.png --out build/Icon.iconset/icon_${s}x$s.png >/dev/null; sips -z $((s*2)) $((s*2)) ../icons/512.png --out build/Icon.iconset/icon_${s}x$s@2x.png >/dev/null; done
iconutil -c icns build/Icon.iconset -o $A/Resources/Icon.icns
codesign --force --sign - build/Dashboard-Helfer.app
codesign --verify --strict build/Dashboard-Helfer.app
ditto -c -k --keepParent build/Dashboard-Helfer.app build/Dashboard-Helfer.zip
