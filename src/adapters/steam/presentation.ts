import { rectNumbers } from "../../diagnostics/log.ts";

export type ClassLookup = (fields: string[]) => Record<string, string> | undefined;

// All styles are attached to the matched session nodes and removed on close.
export function peelInPageBackdrop(root: HTMLElement, lookup: ClassLookup | undefined) {
  const nav = root.closest('[id="virtual keyboard"]');
  const parent = nav?.parentElement;
  const keys = lookup?.(["Positioner", "VirtualKeyboardContainer", "ModalVirtualKeyboardContainer"]);
  const glass = lookup?.(["BackgroundGlass", "Blur"]);
  if (!parent || !nav || !keys || !parent.classList.contains(keys.Positioner)) return;
  const layers = Array.from(parent.children).filter(child =>
    child !== nav && glass && child.classList.contains(glass.BackgroundGlass));
  if (parent.children.length !== 2 || layers.length !== 1 || parent.hasAttribute("data-deckfloat-positioner") ||
      layers[0].hasAttribute("data-deckfloat-glass")) return;
  const doc = root.ownerDocument;
  const style = doc.createElement("style");
  style.textContent = `
    [data-deckfloat-positioner] { position:absolute!important; inset:auto 0 0!important; }
    [data-deckfloat-glass] { opacity:0!important; }
  `;
  const layer = layers[0] as HTMLElement;
  function stop() {
    style.remove();
    layer.removeAttribute("data-deckfloat-glass");
    parent!.removeAttribute("data-deckfloat-positioner");
  }
  const before = rectNumbers(parent);
  try {
    parent.setAttribute("data-deckfloat-positioner", "");
    layer.setAttribute("data-deckfloat-glass", "");
    doc.head.append(style);
    const win = doc.defaultView;
    if (win?.getComputedStyle(parent).position !== "absolute" || win.getComputedStyle(layer).opacity !== "0") {
      stop();
      return;
    }
  } catch {
    stop();
    throw new Error("presentation patch failed");
  }
  return { before, positioner: parent, stop };
}
