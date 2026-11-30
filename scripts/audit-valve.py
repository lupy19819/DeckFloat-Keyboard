"""Read the two pinned Valve UI archives statically, without executing client code."""
from hashlib import sha256
from pathlib import Path
from sys import argv
from zipfile import ZipFile
import re

TARGETS = {
    "275f353463226631c3a43e90994f65a64262c30a961dccd257ccfc4b08f2f1a1": ("1792618285", "steamui/sp.js"),
    "c4ef0ef15369de9076657e67af5b218d95d71402ed3f92a1b3d096fb06a7b69b": ("1794536281", "steamui/virtualkeyboard.js"),
}
if len(argv) < 2:
    raise SystemExit("usage: python3 scripts/audit-valve.py STEAM_WEB_UI_ZIP [...]")
for name in argv[1:]:
    path = Path(name)
    digest = sha256(path.read_bytes()).hexdigest()
    version, grid_path = TARGETS[digest]
    with ZipFile(path) as archive:
        app = archive.read("steamui/sp.js").decode("utf-8")
        grid = app if grid_path == "steamui/sp.js" else archive.read(grid_path).decode("utf-8")
    print(f"Valve {version} {digest}")
    for source, file, patterns in (
        (app, "steamui/sp.js", {
            "nav": r'navID:"virtual keyboard"',
            "keyboard route": r'Keyboard:\(\)=>"/keyboard"',
            "game API route": r'GameAPIOSK:\(\)=>"/gameapiosk"',
            "native id": r'id:\w+,"data-react-nav-root":\w+',
            "open": r'RegisterForUserKeyboardMessages\(this.OnModalKeyboardMessage\)',
            "game open": r'RegisterForGameKeyboardMessages\(this.OnGameKeyboardMessage\)',
            "dismiss": r'RegisterForUserDismissKeyboardMessages\(this.OnDismissKeyboardMessage\)',
            "manager": r'HandleVirtualKeyDown\(\w+,\w+\)\{',
            "dispatch": r'DispatchKeypress\(\w+\)\{this.OnTextEntered.Dispatch',
            "text bridge": r'SteamClient.Input.ControllerKeyboardSendText\(\w+\)',
            "IBus context": r'create_input_context\(',
            "IBus global engine": r'set_global_engine\(',
            "IBus pinyin mapping": r'engineName:"pinyin"',
            "client system build": r'nSteamVersion:\w+\.nSteamVersion',
            "keyboard composition": r'ComputeOverallMinimumRequestedComposition\(',
            "overlay state": r'EnsureCorrectGameOverlayState\(\)\{',
            "modal keyboard route": r'background:"clear",onButtonDown:\w+,children:.{0,200}resumeGame',
            "modal ref factory": r'ShowModalKeyboard:\(\)=>this.ShowVirtualKeyboard\(\w+,\w+,!0\)',
            "modal property": r'get IsVirtualKeyboardModal\(\)\{return this.m_bIsVirtualKeyboardModal\}',
            "inline glass": r'className:\w+\.Positioner,children:\[.{0,100}appearance:"darkblur",visible:!0',
        }),
        (grid, grid_path, {
            "panel": r'ref:this.SetKeyboardDiv,navRef:this.m_keyboardNavRef,role:"grid"',
            "keys": r'"data-key-row":\w+,"data-key-col":\w+',
            "touch": r'onTouchStart:this.HandleTouchStart',
            "controller action": r'StartControllerInputWatchdogTimer\(\)\{SteamClient.Input.SetKeyboardActionset',
            "IME commit": r'OnCommitText\(\w+\)\{.{0,135}HandleVirtualKeyDown\(\w+,!1\)',
        }),
    ):
        for label, pattern in patterns.items():
            match = re.search(pattern, source)
            if not match:
                raise SystemExit(f"{version}: {label} missing in {file}")
            print(f"  {file}:{match.start()} {label}")
    print("  literal rime engine mapping:", 'engineName:"rime"' in app)
