#!/usr/bin/env python3
"""Install the app-owned updater into the per-run generated Tauri project."""
import json, os, pathlib, re, shutil, sys, xml.etree.ElementTree as ET
root=pathlib.Path("src-tauri")
cfg=root/"tauri.conf.json"
app=json.loads(cfg.read_text())
initial=app["identifier"]
phase,slug,root_repo=sys.argv[1:]
if slug.lower()!=slug or not re.fullmatch("[a-z]+",slug): raise SystemExit("Invalid app")
owner="marcusdhaynes"
if not re.fullmatch("[a-zA-Z]+",root_repo) or initial!=f"com.{owner}.{slug}": raise SystemExit("Unexpected source app")
pin=os.environ["APP_CERT_SHA256"]
if not re.fullmatch("[0-9a-f]{64}",pin): raise SystemExit("Invalid signer certificate pin")
proof=phase=="proof"
if phase not in {"proof","production"}: raise SystemExit("Invalid mode")
if not proof and (os.environ.get("GITHUB_REF")!="refs/heads/main" or os.environ.get("GITHUB_REPOSITORY")!=f"{owner}/{root_repo}"): raise SystemExit("Stable ID is reserved for approved builds in the original repo")
if os.environ.get("PHASE")!=phase: raise SystemExit("Build mode did not match workflow context")
if not os.environ.get("VERSION_CODE","").isdigit(): raise SystemExit("No valid version code")
code=int(os.environ["VERSION_CODE"])
if not 1<=code<=2100000000: raise SystemExit("Version code out of range")
if len(sys.argv)!=4: raise SystemExit("Unexpected setup args")
app["identifier"]=f"{initial}.updaterproof" if proof else f"{initial}.stable"
if proof: app["productName"]+=" Updater Proof"
app.setdefault("bundle",{}).setdefault("android",{})["versionCode"]=code
cfg.write_text(json.dumps(app,indent=2)+"\n")
