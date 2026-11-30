import type { SteamHost } from "../adapters/steam/contract.ts";

export function validCredential(value: string) {
  const text = value.trim();
  return text.length <= 190 && /^github_pat_[A-Za-z0-9_]{20,179}$/.test(text);
}

// The DOM owns this field. React must never restore an earlier value after
// Steam's native insertion. The observer exposes status only, not secret text.
export function observeCredentialField(field: HTMLInputElement, report: (state: "empty" | "invalid" | "ready") => void) {
  const win = field.ownerDocument.defaultView;
  let last: string | undefined;
  const sync = () => {
    const state = !field.value.trim() ? "empty" : validCredential(field.value) ? "ready" : "invalid";
    if (state !== last) { last = state; report(state); }
  };
  const capture = (event: Event, value: string | null | undefined) => {
    if (event.target !== field || field.ownerDocument.activeElement !== field || !event.cancelable || !value || !validCredential(value)) return;
    event.preventDefault();
    field.value = value.trim();
    sync();
  };
  const paste = (event: ClipboardEvent) => capture(event, event.clipboardData?.getData("text/plain"));
  const before = (event: InputEvent) => {
    if (event.inputType === "insertFromPaste") capture(event, event.data ?? event.dataTransfer?.getData("text/plain"));
  };
  field.addEventListener("paste", paste, true);
  field.addEventListener("beforeinput", before, true);
  field.addEventListener("input", sync);
  const timer = win?.setInterval(sync, 100);
  sync();
  return () => {
    if (timer !== undefined) win?.clearInterval(timer);
    field.removeEventListener("paste", paste, true);
    field.removeEventListener("beforeinput", before, true);
    field.removeEventListener("input", sync);
    field.value = "";
  };
}

export async function pasteCredentialField(field: HTMLInputElement, current: () => boolean) {
  const doc = field.ownerDocument;
  const win = doc.defaultView as SteamHost | null;
  if (!current() || !field.isConnected || field.disabled) return "closed";
  if (!win || typeof win.SteamClient?.Browser?.Paste !== "function") return "unavailable";
  field.focus();
  if (doc.activeElement !== field) return "focus";
  field.select();
  try { win.SteamClient.Browser.Paste(); } catch { return "unavailable"; }
  await new Promise<void>(resolve => win.setTimeout(resolve, 450));
  if (!current() || !field.isConnected) return "closed";
  return validCredential(field.value) ? "ready" : field.value.trim() ? "invalid" : "empty";
}
