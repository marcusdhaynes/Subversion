#!/usr/bin/env python3
"""Disposable emulator only. Native official→candidate, synthetic local subtitle, no accounts/network."""
import hashlib,pathlib,re,subprocess,sys,tempfile,time,xml.etree.ElementTree as ET
PKG="com.marcusdhaynes.subversion"
FILE="fixture.en.srt"
TITLE="fixture"
SMOKE_TITLE="FixtureA"
ALPHA="Fixture subtitle alpha"
BETA="Fixture subtitle beta"
SRT=("1\n00:00:01,000 --> 00:00:02,000\n"+ALPHA+"\n\n2\n00:00:03,000 --> 00:00:04,000\n"+BETA+"\n").encode()
def adb(*args,check=True):
 p=subprocess.run(["adb",*args],capture_output=True,text=True)
 if check and p.returncode:raise RuntimeError("adb "+str(args)+": "+p.stderr+" "+p.stdout)
 return p.stdout
def nodes():
 adb("shell","uiautomator","dump","/sdcard/subversion-test-ui.xml")
 return list(ET.fromstring(adb("shell","cat","/sdcard/subversion-test-ui.xml")).iter("node"))
def center(n):
 x1,y1,x2,y2=map(int,re.findall(r"\d+",n.get("bounds","")))
 if x2<=x1 or y2<=y1:raise ValueError("hidden")
 return str((x1+x2)//2),str((y1+y2)//2)
def visible(n):
 try:center(n);return True
 except ValueError:return False
def lab(n):return (n.get("text") or "",n.get("content-desc") or "")
def diagnostic(msg):
 try: print(msg,[(n.get("text"),n.get("content-desc"),n.get("bounds")) for n in nodes() if n.get("text") or n.get("content-desc")])
 except Exception as e:print(msg,type(e).__name__)
def dismiss_launcher():
 try:
  all=nodes()
  titles=[n for n in all if n.get("package")=="android" and n.get("resource-id")=="android:id/alertTitle" and n.get("text")=="Pixel Launcher isn't responding"]
  closes=[n for n in all if n.get("package")=="android" and n.get("resource-id")=="android:id/aerr_close" and n.get("text")=="Close app"]
  if len(titles)==1 and len(closes)==1 and visible(closes[0]):
   adb("shell","input","tap",*center(closes[0]));print("Dismissed unrelated Pixel Launcher system dialog");return True
 except Exception:pass
 return False
def crash_gate():
 for arg in [("logcat","-d","-b","crash"),("logcat","-d","-b","events","-s","am_crash","am_anr")]:
  if PKG in adb(*arg,check=False):raise AssertionError("Subversion crash/ANR recorded")
def click(labels,timeout=35,contains=False):
 until=time.monotonic()+timeout
 while time.monotonic()<until:
  try:
   if dismiss_launcher():continue
   for n in nodes():
    if not visible(n):continue
    if any((x in v if contains else x==v) for x in labels for v in lab(n)):
     adb("shell","input","tap",*center(n));return
  except (RuntimeError,ValueError,ET.ParseError):pass
  time.sleep(.5)
 diagnostic("UI at click failure");raise AssertionError("No control "+str(labels))
def wait_text(target,timeout=45,scroll=False):
 until=time.monotonic()+timeout;attempt=0
 while time.monotonic()<until:
  try:
   if dismiss_launcher():continue
   if any(visible(n) and any(target in v for v in lab(n)) for n in nodes()):return
  except (RuntimeError,ValueError,ET.ParseError):pass
  if scroll and attempt%3==2:adb("shell","input","swipe","1800","750","500","750","400",check=False)
  attempt+=1;time.sleep(.5)
 diagnostic("UI at text failure");raise AssertionError("Missing "+target)
def launch():
 component=adb("shell","cmd","package","resolve-activity","--brief",PKG).strip().splitlines()[-1]
 assert component.startswith(PKG+"/")
 adb("logcat","-c")
 assert "Status: ok" in adb("shell","am","start","-W","-n",component)
 wait_text("Open Media Subtitle Database",timeout=70)
 crash_gate()
def choose_file():
 seen=False;until=time.monotonic()+100;actions=0
 while time.monotonic()<until and actions<22:
  try:
   all=[n for n in nodes() if visible(n)];docs=[n for n in all if n.get("package","").endswith("documentsui")]
   if not docs:
    if seen and any(n.get("package")==PKG for n in all):return
    time.sleep(1);continue
   seen=True;chosen=None
   for label in ["Open","OPEN","Select","SELECT"]:
    chosen=next((n for n in docs if label in lab(n) and n.get("clickable")=="true" and n.get("enabled")=="true"),None)
    if chosen is not None:break
   if chosen is None:chosen=next((n for n in docs if FILE in lab(n)),None)
   if chosen is None:
    for label in ["Downloads","Download","Show roots","Open navigation drawer","Navigate up","Browse"]:
     chosen=next((n for n in docs if label in lab(n)),None)
     if chosen is not None:break
   if chosen is not None:
    print("picker",lab(chosen));adb("shell","input","tap",*center(chosen));actions+=1;time.sleep(1.5)
   else:time.sleep(1)
  except (RuntimeError,ValueError,ET.ParseError):time.sleep(1)
 diagnostic("Picker unresolved");raise AssertionError("Synthetic subtitle picker")
def keyboard_control(label):
 # Real hardware keyboard navigation; no injected JavaScript or app internals.
 for step in range(44):
  focused=[n for n in nodes() if n.get("focused")=="true" and n.get("package")==PKG]
  print("keyboard focus",step,[lab(n) for n in focused])
  if any(label in v for n in focused for v in lab(n)):
   adb("shell","input","keyevent","KEYCODE_ENTER");return
  adb("shell","input","keyevent","KEYCODE_TAB")
 raise AssertionError("Keyboard could not focus "+label)
def first():
 m=re.search(r"firstInstallTime=([^\n]+)",adb("shell","dumpsys","package",PKG));assert m;return m.group(1).strip()
def import_fixture():
 click(["Import Any File","Import Subtitles"],contains=True)
 try:
  wait_text("Universal Subtitle Import Engine",timeout=8)
 except AssertionError:
  keyboard_control("Import Subtitles")
  wait_text("Universal Subtitle Import Engine")
 click(["Click to browse or drag & drop any subtitle file here"],contains=True)
 choose_file()
 wait_text(TITLE,timeout=60)
 wait_text(ALPHA,timeout=60);wait_text(BETA,timeout=60)
 print("PASS synthetic local SRT parsed two lines")
def verify_project(title=TITLE,lines=True):
 launch();wait_text(title,timeout=60)
 if lines:
  wait_text(ALPHA,timeout=60,scroll=True);wait_text(BETA,timeout=60,scroll=True)
 crash_gate()
def edit_title():
 # Actual visible project input; explicit local UI editing, no state injection.
 click(["Project Aurora"],contains=True)
 if not adb("shell","input","keycombination","113","29",check=False):
  pass
 adb("shell","input","keyevent","KEYCODE_MOVE_END",check=False)
 adb("shell","input","keyevent",*["KEYCODE_DEL"]*25,check=False)
 adb("shell","input","text",SMOKE_TITLE)
 adb("shell","input","keyevent","66")
 wait_text(SMOKE_TITLE,timeout=45)
 print("PASS baseline local project title edit through native UI")

def export_preview():
 adb("shell","input","swipe","1000","350","1000","800","400",check=False)
 click(["Export Subtitles"],contains=True)
 try:wait_text("Download .SRT",timeout=8)
 except AssertionError:
  keyboard_control("Export Subtitles")
  wait_text("Download .SRT")
 wait_text("Subtitles Transfer Hub")
 # Require the full rendered export textarea exactly equals the original fixture,
 # rather than a fragmented count label or underlying editor text.
 assert any(visible(n) and n.get("text","").encode()==SRT for n in nodes()),"Rendered export bytes differ from fixture"
 print("PASS native SRT export preview byte-perfect, both timestamps and cues")
assert len(sys.argv)==3
assert adb("get-serialno").strip().startswith("emulator-") and adb("shell","getprop","ro.kernel.qemu").strip()=="1"
abis=adb("shell","getprop","ro.product.cpu.abilist").strip().split(",");print("emulator ABI",abis,"bridge",adb("shell","getprop","ro.dalvik.vm.native.bridge").strip())
assert "arm64-v8a" in abis,"ARM64 translation unavailable: no install attempted"
assert "package:" not in adb("shell","pm","path",PKG,check=False)
adb("shell","cmd","connectivity","airplane-mode","enable");adb("shell","svc","wifi","disable");adb("shell","svc","data","disable")
assert adb("shell","settings","get","global","airplane_mode_on").strip()=="1"
assert adb("shell","settings","get","global","wifi_on").strip()=="0"
# Larger tablet-like logical viewport on the disposable emulator only.
# Original phone portrait toolbar is clipped; this is not a portrait UI claim.
adb("shell","wm","size","1600x2200")
adb("shell","wm","density","160")
print("test viewport",adb("shell","wm","size").strip(),adb("shell","wm","density").strip())
time.sleep(2)
assert "Success" in adb("install",sys.argv[1])
assert "primaryCpuAbi=arm64-v8a" in adb("shell","dumpsys","package",PKG)
before=first()
with tempfile.TemporaryDirectory() as td:
 path=pathlib.Path(td)/FILE;path.write_bytes(SRT)
 for i in range(20):
  try:adb("shell","mkdir","-p","/sdcard/Download");adb("push",str(path),"/sdcard/Download/"+FILE);break
  except RuntimeError:
   if i==19:raise
   time.sleep(2)
 adb("shell","am","broadcast","-a","android.intent.action.MEDIA_SCANNER_SCAN_FILE","-d","file:///sdcard/Download/"+FILE,check=False)
 launch();edit_title()
 time.sleep(3);adb("shell","am","force-stop",PKG)
 verify_project(SMOKE_TITLE,False);print("PASS baseline retained local edited title")
 imported=False
 observed_title=SMOKE_TITLE
 try:
  import_fixture()
  time.sleep(4);adb("shell","am","force-stop",PKG)
  verify_project();imported=True;observed_title=TITLE;print("PASS baseline persisted synthetic SRT project through restart")
 except Exception as err:
  print("Baseline SRT import UI gate failed:",str(err))
  adb("shell","am","force-stop",PKG)
  launch()
  if any(visible(n) and any(TITLE in v for v in lab(n)) for n in nodes()):observed_title=TITLE
  wait_text(observed_title)
 adb("shell","am","force-stop",PKG)
 assert "Success" in adb("install","-r",sys.argv[2]);assert first()==before,"install time changed"
 assert "primaryCpuAbi=arm64-v8a" in adb("shell","dumpsys","package",PKG)
 assert "versionCode=1021" in adb("shell","dumpsys","package",PKG)
 verify_project(observed_title,imported)
 print("PASS exact signed native upgrade retained local synthetic project title and install identity")
 if not imported:
  import_fixture()
  time.sleep(3);adb("shell","am","force-stop",PKG);verify_project()
 export_preview()
 original=pathlib.Path(td)/"original.srt";adb("pull","/sdcard/Download/"+FILE,str(original))
 assert original.read_bytes()==SRT
 assert adb("shell","settings","get","global","airplane_mode_on").strip()=="1"
 assert adb("shell","settings","get","global","wifi_on").strip()=="0"
 print("PASS same-package/signer native .20→.21 preserved installation and original local SRT/project, offline import/view/restart/export preview; source_sha256="+hashlib.sha256(SRT).hexdigest())
 assert imported,"Baseline SRT import/restart before upgrade not proven; title continuity and candidate import proof only"
