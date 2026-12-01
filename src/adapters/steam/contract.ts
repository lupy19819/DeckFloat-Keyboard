export type Owner = {
  BrowserWindow?: Window;
  m_BrowserWindow?: Window;
  MainRunningAppID?: number;
  VirtualKeyboardManager?: Manager;
  MenuStore?: { GetOpenSideMenu?(): number };
  m_MenuStore?: { m_eOpenSideMenu?: number };
  History?: { location?: { pathname?: string }; listen?(callback: () => void): () => void };
};
export type Manager = {
  IsVirtualKeyboardModal?: { Value?: boolean };
  m_ActiveElementProps?: { onTextEntered?: unknown };
  HandleVirtualKeyDown?(text: string, shift: boolean): void;
  SetVirtualKeyboardVisible?(): void;
  SetVirtualKeyboardHidden?(): void;
  m_currentVirtualKeyboardRef?: object | null;
  OnActiveElementChanged?: { Register?(callback: () => void): { Unregister(): void } };
  IsShowingVirtualKeyboard?: { Value?: boolean; Subscribe?(callback: (open: boolean) => void): { Unsubscribe(): void } };
};
type Registration = { unregister(): void };
export type SteamHost = Window & {
  SteamUIStore?: { ActiveWindowInstance?: Owner; WindowStore?: { SteamUIWindows?: Owner[]; GamepadUIMainWindowInstance?: Owner } };
  SteamClient?: {
    System?: {
      GetSystemInfo?(): Promise<{ nSteamVersion?: unknown }>;
      RegisterForOnSuspendRequest?(callback: () => void): Registration;
      RegisterForOnResumeFromSuspend?(callback: () => void): Registration;
      UI?: { RegisterForFocusChangeEvents?(callback: () => void): Registration; RegisterForOverlayGameWindowFocusChanged?(callback: () => void): Registration } };
    UI?: { RegisterDesiredSteamUIWindowsChanged?(callback: () => void): Registration };
    Browser?: { Paste?(): void };
    Input?: {
      RegisterForControllerStateChanges?(callback:(changes:unknown)=>void): Registration;
      ControllerKeyboardSetKeyState?(key: number, state: boolean): void;
      RegisterForUserKeyboardMessages?(callback: () => void): Registration;
      RegisterForGameKeyboardMessages?(callback: () => void): Registration;
      RegisterForUserDismissKeyboardMessages?(callback: () => void): Registration;
    };
  };
};

export function keyboardRoot(document: Document): HTMLElement | undefined {
  const roots = document.querySelectorAll<HTMLElement>('[id="virtual keyboard"]');
  if (roots.length !== 1) return;
  const panels = roots[0].querySelectorAll<HTMLElement>('[role="grid"]');
  const candidates = Array.from(panels).filter((panel) =>
    panel.querySelectorAll("[data-key][data-key-row][data-key-col]").length >= 8);
  if (candidates.length !== 1) return;
  const root = candidates[0];
  if (
    root.getClientRects().length &&
    root.offsetWidth > 0 &&
    root.offsetHeight > 0 &&
    (document.defaultView?.getComputedStyle(root).visibility === "visible" ||
      root.hasAttribute("data-df-owned-hidden") || root.hasAttribute("data-df-closing-native"))
  ) return root;
}

export function nonSecretTarget(target: Element | null): target is HTMLInputElement | HTMLTextAreaElement {
  return Boolean(target?.matches(
    'textarea:not([readonly]):not([disabled]), input:is([type="text"],[type="search"],:not([type])):not([readonly]):not([disabled])',
  ));
}

export function submitSample(manager: Manager | undefined, root: HTMLElement, valid: () => boolean) {
  if (!valid() || typeof manager?.HandleVirtualKeyDown !== "function" || keyboardRoot(root.ownerDocument) !== root) {
    return "blocked";
  }
  try {
    manager.HandleVirtualKeyDown("DeckFloat 中文验证 123，OK", false);
    return "called";
  } catch {
    return "error";
  }
}
