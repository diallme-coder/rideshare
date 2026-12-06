#!/usr/bin/env python3
"""
Generate the Android/iOS platform folders for both Flutter apps and wire in the
Google Maps key WITHOUT committing it:

  Android  ->  android/local.properties      MAPS_API_KEY=...   (gitignored by Flutter)
  iOS      ->  ios/Flutter/Maps.xcconfig     MAPS_API_KEY=...   (gitignored below)

Usage (from mobile/):
  MAPS_API_KEY=your-key python3 scripts/setup_platforms.py
"""
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APPS = {"customer_app": "ConakryGo", "driver_app": "ConakryGo Chauffeur"}
KEY = os.environ.get("MAPS_API_KEY", "")

PERMISSIONS = [
    "android.permission.INTERNET",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.ACCESS_COARSE_LOCATION",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.CAMERA",
    "android.permission.WAKE_LOCK",
]


def sh(cmd, cwd):
    print("$", " ".join(cmd))
    subprocess.run(cmd, cwd=cwd, check=True)


def patch_android(app: Path, label: str):
    manifest = app / "android/app/src/main/AndroidManifest.xml"
    m = manifest.read_text()
    for p in PERMISSIONS:
        if p not in m:
            m = m.replace("<application", f'<uses-permission android:name="{p}"/>\n    <application', 1)
    if "com.google.android.geo.API_KEY" not in m:
        m = re.sub(r"(<application[^>]*>)", r'\1\n        <meta-data android:name="com.google.android.geo.API_KEY" android:value="${MAPS_API_KEY}"/>', m, count=1)
    m = re.sub(r'android:label="[^"]*"', f'android:label="{label}"', m, count=1)
    manifest.write_text(m)

    kts = app / "android/app/build.gradle.kts"
    groovy = app / "android/app/build.gradle"
    if kts.exists():
        g = kts.read_text()
        if "MAPS_API_KEY" not in g:
            g = g.replace("defaultConfig {", """defaultConfig {
        val localProps = java.util.Properties().apply { val f = rootProject.file("local.properties"); if (f.exists()) f.inputStream().use { load(it) } }
        manifestPlaceholders["MAPS_API_KEY"] = localProps.getProperty("MAPS_API_KEY") ?: System.getenv("MAPS_API_KEY") ?: \"\"""", 1)
        g = re.sub(r"minSdk\s*=\s*flutter\.minSdkVersion", "minSdk = 23", g)
        kts.write_text(g)
    elif groovy.exists():
        g = groovy.read_text()
        if "MAPS_API_KEY" not in g:
            g = g.replace("defaultConfig {", """defaultConfig {
        def localProps = new Properties()
        def lf = rootProject.file('local.properties')
        if (lf.exists()) lf.withInputStream { localProps.load(it) }
        manifestPlaceholders = [MAPS_API_KEY: localProps.getProperty('MAPS_API_KEY', System.getenv('MAPS_API_KEY') ?: '')]""", 1)
        g = re.sub(r"minSdk(Version)?\s+flutter\.minSdkVersion", "minSdkVersion 23", g)
        groovy.write_text(g)

    lp = app / "android/local.properties"
    lines = lp.read_text().splitlines() if lp.exists() else []
    lines = [l for l in lines if not l.startswith("MAPS_API_KEY=")]
    if KEY:
        lines.append(f"MAPS_API_KEY={KEY}")
    lp.write_text("\n".join(lines) + "\n")


def patch_ios(app: Path, label: str):
    ios = app / "ios"
    if not ios.exists():
        return
    (ios / "Flutter/Maps.xcconfig").write_text(f"MAPS_API_KEY={KEY}\n")
    for cfg in ["Debug.xcconfig", "Release.xcconfig"]:
        p = ios / "Flutter" / cfg
        t = p.read_text()
        if "Maps.xcconfig" not in t:
            p.write_text(t + '\n#include? "Maps.xcconfig"\n')
    gi = ios / ".gitignore"
    t = gi.read_text() if gi.exists() else ""
    if "Maps.xcconfig" not in t:
        gi.write_text(t + "\nFlutter/Maps.xcconfig\n")

    plist = ios / "Runner/Info.plist"
    t = plist.read_text()
    extras = {
        "GMSApiKey": "$(MAPS_API_KEY)",
        "NSLocationWhenInUseUsageDescription": "ConakryGo utilise votre position pour trouver un chauffeur près de vous.",
        "NSLocationAlwaysAndWhenInUseUsageDescription": "ConakryGo utilise votre position pendant les courses.",
        "NSCameraUsageDescription": "Prenez en photo vos documents pour la vérification.",
        "NSPhotoLibraryUsageDescription": "Choisissez une photo de vos documents.",
    }
    for k, v in extras.items():
        if f"<key>{k}</key>" not in t:
            t = t.replace("<dict>", f"<dict>\n\t<key>{k}</key>\n\t<string>{v}</string>", 1)
    t = re.sub(r"(<key>CFBundleDisplayName</key>\s*<string>)[^<]*(</string>)", rf"\g<1>{label}\g<2>", t)
    plist.write_text(t)

    delegate = ios / "Runner/AppDelegate.swift"
    d = delegate.read_text()
    if "GMSServices" not in d:
        d = d.replace("import Flutter", "import Flutter\nimport GoogleMaps", 1)
        d = d.replace("GeneratedPluginRegistrant.register(with: self)",
                      'GMSServices.provideAPIKey(Bundle.main.object(forInfoDictionaryKey: "GMSApiKey") as? String ?? "")\n    GeneratedPluginRegistrant.register(with: self)', 1)
        delegate.write_text(d)


def main():
    if not KEY:
        print("warning: MAPS_API_KEY is empty — maps will be blank until you add it to android/local.properties and ios/Flutter/Maps.xcconfig", file=sys.stderr)
    for app, label in APPS.items():
        path = ROOT / app
        sh(["flutter", "create", ".", "--platforms=android,ios", "--org", "gn.conakrygo"], cwd=path)
        patch_android(path, label)
        patch_ios(path, label)
        sh(["flutter", "pub", "get"], cwd=path)
    print("\nDone. Add google-services.json / GoogleService-Info.plist from Firebase, then: flutter run --dart-define=API_BASE=https://your-api")


if __name__ == "__main__":
    main()
