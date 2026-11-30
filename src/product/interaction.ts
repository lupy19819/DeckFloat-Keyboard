// Valve dispatches both phases as CustomEvents with a numeric detail.button.
// Keep Steam guide/keyboard shortcuts outside this navigation subtree untouched.
const capacitive = new Set([17, 18, 19, 21]);

export function watchGamepad(nav: Element, signal: AbortSignal, trace: (button: number, phase: number, fallback: number) => void,
    isCustom: () => boolean) {
  for (const [name, phase] of [["vgp_onbuttondown", 1], ["vgp_onbuttonup", 2]] as const) {
    nav.addEventListener(name, event => {
      const value: unknown = (event as CustomEvent<{ button?: unknown }>).detail?.button;
      const button = typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 28 ? value : 0;
      trace(button, phase, 0);
      if (isCustom() && !capacitive.has(button)) {
        // The hidden native grid must not navigate or submit a key behind the custom panel.
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, { capture: true, signal });
  }
}

export function auditKeyCenters(panel: HTMLElement, selector: string) {
  const document = panel.ownerDocument;
  let checked = 0;
  let missed = 0;
  let clipped = 0;
  for (const key of panel.querySelectorAll<HTMLElement>(selector)) {
    if (key.closest("[hidden]") || document.defaultView?.getComputedStyle(key).visibility !== "visible") continue;
    const { x, y, width, height } = key.getBoundingClientRect();
    if (width <= 0 || height <= 0) continue;
    checked++;
    const cx = x + width / 2;
    const cy = y + height / 2;
    if (cx < 0 || cy < 0 || cx >= document.documentElement.clientWidth || cy >= document.documentElement.clientHeight) {
      clipped++;
    } else if (!key.contains(document.elementFromPoint(cx, cy))) {
      missed++;
    }
  }
  return { checked, missed, clipped };
}
