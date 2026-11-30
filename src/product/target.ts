import { keyboardRoot, nonSecretTarget } from "../adapters/steam/contract.ts";
import { openMenu, insideMenu } from "../adapters/steam/sidebars.ts";
import type { Owner, SteamHost } from "../adapters/steam/contract.ts";

export function bindTarget(host: SteamHost, owner: Owner, root: HTMLElement) {
  const manager = owner.VirtualKeyboardManager;
  const document = root.ownerDocument;

  function identity() {
    const active = document.activeElement;
    const route = owner.History?.location?.pathname;
    const app = owner.MainRunningAppID;
    if (!manager || typeof manager.HandleVirtualKeyDown !== "function" ||
        manager !== owner.VirtualKeyboardManager || host.SteamUIStore?.ActiveWindowInstance !== owner ||
        !manager.IsShowingVirtualKeyboard?.Value || keyboardRoot(document) !== root) return;
    const gameModal = route === "/keyboard" && Number(app) > 0 &&
      (active === document.body || active === document.documentElement) &&
      manager.IsVirtualKeyboardModal?.Value === true &&
      !manager.m_ActiveElementProps?.onTextEntered;
    if (!nonSecretTarget(active) && !gameModal) return;
    return { active, route, app, ref: gameModal ? manager.m_currentVirtualKeyboardRef : undefined,
      callback: manager.m_ActiveElementProps?.onTextEntered };
  }

  function read() {
    if (!document.hasFocus()) return;
    const current=identity();
    if(!current) return;
    const menu=openMenu(host,owner);
    if(menu===0) return current;
    if((menu===1||menu===2)&&nonSecretTarget(current.active)&&insideMenu(document,current.active,menu)) return current;
    return undefined;
  }
  function same(previous: ReturnType<typeof identity>, next: ReturnType<typeof identity>) {
    return !!previous && !!next && previous.active === next.active && previous.route === next.route &&
      previous.app === next.app && previous.ref === next.ref;
  }
  function matches(previous: ReturnType<typeof read>) {
    const next = read();
    return same(previous, next) && previous?.callback === next?.callback;
  }
  function changed(previous: ReturnType<typeof identity>) {
    if (!previous) return false;
    const next = identity();
    if (next) {
      if (nonSecretTarget(previous.active) && (next.active === document.body || next.active === document.documentElement) && previous.route === next.route && previous.app === next.app) return false;
      return !same(previous, next);
    }
    const active = document.activeElement;
    // A password/unsupported input is a real target change; a temporary body focus is not.
    return !!active && active !== previous.active && !!active.matches('input,textarea,[contenteditable=true]');
  }

  function commit(previous: ReturnType<typeof read>, text: string, editing = false) {
    if (!matches(previous)) return 2;
    if (editing ? !["Backspace", "Enter"].includes(text) : (!text || text.length > 256 || /[\u0000-\u001f\u007f]/.test(text) ||
        /^(Backspace|Enter|Tab|Arrow(Left|Right|Up|Down)|VK\w+)$/.test(text))) return 3;
    try {
      manager!.HandleVirtualKeyDown!(text, false);
      return 1;
    } catch {
      return 4;
    }
  }
  function paste(previous: ReturnType<typeof read>) {
    if (!matches(previous) || !previous) return false;
    // Steam's browser paste targets the focused editable element. Game modal uses
    // Steam Input's documented Ctrl+V sequence (EHIDKeyboardKey.LControl=103, V=25).
    const client = (document.defaultView as SteamHost | null)?.SteamClient ?? host.SteamClient;
    if (nonSecretTarget(previous.active)) {
      try { if (typeof client?.Browser?.Paste !== "function") return false; client.Browser.Paste(); return true; }
      catch { return false; }
    }
    const input = client?.Input;
    if (typeof input?.ControllerKeyboardSetKeyState !== "function") return false;
    let ctrl = false, v = false, ok = true;
    try {
      ctrl = true; input.ControllerKeyboardSetKeyState(103, true);
      if (!matches(previous)) return false;
      v = true; input.ControllerKeyboardSetKeyState(25, true);
    } catch { ok = false; }
    finally {
      if (v) try { input.ControllerKeyboardSetKeyState(25, false); } catch { ok = false; }
      if (ctrl) try { input.ControllerKeyboardSetKeyState(103, false); } catch { ok = false; }
    }
    return ok;
  }
  function sensitive() { const el=document.activeElement; return !!el && !!el.matches("input,textarea,[contenteditable=true]") && !nonSecretTarget(el); }
  return { read, matches, sameRecipient: same, changed, sensitive, commit, paste };
}
