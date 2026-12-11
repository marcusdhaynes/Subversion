#!/usr/bin/env python3
import json, os, pathlib, shutil, xml.etree.ElementTree as ET
root=pathlib.Path("src-tauri")
src=root/"gen/android/app/src/main"
if not src.is_dir(): raise SystemExit("Android project has not been generated")
ns="http://schemas.android.com/apk/res/android"
ET.register_namespace("android",ns)
def attr(k): return "{"+ns+"}"+k
manifest=src/"AndroidManifest.xml"
tree=ET.parse(manifest); m=tree.getroot(); app=m.find("application")
if app is None: raise SystemExit("Missing application")
launchers=[a for a in app.findall("activity") if any(
  f.find("action[@"+attr("name")+"='android.intent.action.MAIN']") is not None and
  f.find("category[@"+attr("name")+"='android.intent.category.LAUNCHER']") is not None
  for f in a.findall("intent-filter"))]
if len(launchers)!=1: raise SystemExit("Expected exactly one launcher")
for name in ["REQUEST_INSTALL_PACKAGES","UPDATE_PACKAGES_WITHOUT_USER_ACTION","RECEIVE_BOOT_COMPLETED","ACCESS_NETWORK_STATE"]:
    ET.SubElement(m,"uses-permission",{attr("name"):"android.permission."+name})
ET.SubElement(launchers[0],"meta-data",{attr("name"):"android.app.shortcuts",attr("resource"):"@xml/somniel_android_update_shortcuts"})
ET.SubElement(app,"activity",{attr("name"):"somniel.updates.UpdateSettings",attr("exported"):"true",attr("label"):"Android Updates"})
receiver=ET.SubElement(app,"receiver",{attr("name"):"somniel.updates.UpdateReceiver",attr("exported"):"false"})
ET.SubElement(ET.SubElement(receiver,"intent-filter"),"action",{attr("name"):"android.intent.action.MY_PACKAGE_REPLACED"})
ET.SubElement(app,"service",{attr("name"):"somniel.updates.UpdateJob",attr("exported"):"true",attr("permission"):"android.permission.BIND_JOB_SERVICE"})
tree.write(manifest,encoding="UTF-8",xml_declaration=True)
pkg=json.loads((root/"tauri.conf.json").read_text())["identifier"]
path=src/"res/xml/somniel_android_update_shortcuts.xml";path.parent.mkdir(parents=True,exist_ok=True)
path.write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="{ns}">
  <shortcut android:shortcutId="somniel_updates" android:enabled="true" android:shortcutShortLabel="@string/somniel_android_updates">
    <intent android:action="android.intent.action.VIEW" android:targetPackage="{pkg}" android:targetClass="somniel.updates.UpdateSettings"/>
  </shortcut>
</shortcuts>\n''')
label=src/"res/values/somniel_android_update_strings.xml"
label.write_text('<resources><string name="somniel_android_updates">Android Updates</string></resources>\n')
java=src/"java/somniel/updates";java.mkdir(parents=True,exist_ok=True)
for f in pathlib.Path("tools/android-updates/java").glob("*.java"):shutil.copyfile(f,java/f.name)
proof=os.environ["PHASE"]=="proof"
base="" if proof else f"https://github.com/{os.environ['GITHUB_REPOSITORY']}/releases/"
cert=os.environ["APP_CERT_SHA256"]
(java/"Channel.java").write_text(f'package somniel.updates; final class Channel {{ static final String BASE = "{base}"; static final String CERT = "{cert}"; static final boolean TEST = {str(proof).lower()}; }}\n')
