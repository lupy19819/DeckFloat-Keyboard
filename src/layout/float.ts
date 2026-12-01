import { translate } from "../product/i18n.ts";
import type { Locale } from "../product/i18n.ts";
import { clamp, fit, initialGeometry } from "./geometry.ts";
import type { Geometry } from "./geometry.ts";

const attribute = "data-deckfloat-m0";
export const controlStyle =
  "position:absolute;z-index:10;min-height:28px;background:#172b3c;color:white;border:1px solid #83b9df;touch-action:none;user-select:none;font:16px sans-serif";

export function isolateControl(element: HTMLButtonElement, signal: AbortSignal) {
  // The native grid handles TouchEvent and MouseEvent as well as pointer navigation.
  for (const type of ["touchstart", "touchmove", "touchend", "touchcancel", "mousedown", "mouseup"]) {
    element.addEventListener(type, (event) => event.stopPropagation(), { signal, passive: true });
  }
}

export function floatKeyboard(root: HTMLElement, fail: (reason: number) => void, sample: () => void,locale?:Locale) {
  const doc = root.ownerDocument;
  const win = doc.defaultView!;
  let geometry = { ...initialGeometry };
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const style = doc.createElement("style");
  style.textContent = `[${attribute}] {
    position:fixed!important; inset:var(--deckfloat-top) auto auto var(--deckfloat-left)!important;
    width:var(--deckfloat-width)!important; height:var(--deckfloat-height)!important; box-sizing:border-box!important;
    margin:0!important; min-width:0!important; max-width:none!important; translate:none!important; rotate:none!important; scale:none!important;
    transform-origin:top left!important; transform:scale(var(--deckfloat-scale))!important;
    transition:none!important; animation:none!important;
  }`;
  const box = { width: root.offsetWidth, height: root.offsetHeight };
  const viewport = () => ({ width: doc.documentElement.clientWidth, height: doc.documentElement.clientHeight });
  let disposed = false;
  function paint() {
    const bounds = fit(box, viewport(), geometry);
    root.style.setProperty("--deckfloat-top", `${bounds.top}px`);
    root.style.setProperty("--deckfloat-left", `${bounds.left}px`);
    root.style.setProperty("--deckfloat-width", `${box.width}px`);
    root.style.setProperty("--deckfloat-height", `${box.height}px`);
    root.style.setProperty("--deckfloat-scale", String(bounds.scale));
    const rect = root.getBoundingClientRect();
    const hit = doc.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const aligned = Math.abs(rect.left - bounds.left) <= 3 && Math.abs(rect.top - bounds.top) <= 3 &&
      Math.abs(rect.width - box.width * bounds.scale) <= 3 &&
      Math.abs(rect.height - box.height * bounds.scale) <= 3;
    if (!aligned || !root.contains(hit)) {
      sample();
      release();
      fail(aligned ? 2 : 1);
    }
  }

  const move = handle("移动面板", "left:0;top:0");
  const resize = handle("缩放面板", "right:0;bottom:0");
  function handle(label: string, placement: string) {
    const element = doc.createElement("button");
    element.tabIndex = -1;
    element.type = "button";
    element.textContent = translate(locale,label);
    element.style.cssText = `${controlStyle};${placement}`;
    return element;
  }

  let drag: { id: number; x: number; y: number; base: Geometry } | undefined;
  for (const [element, resizing] of [[move, false], [resize, true]] as const) {
    isolateControl(element, signal);
    element.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!event.isPrimary || event.button !== 0 || drag || !event.isTrusted) return;
      try {
        element.setPointerCapture(event.pointerId);
      } catch {
        fail(4);
        release();
        return;
      }
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, base: { ...geometry } };
    }, { signal });
    element.addEventListener("pointermove", (event) => {
      if (drag?.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (Math.hypot(dx, dy) < 5 && geometry.x === drag.base.x &&
        geometry.y === drag.base.y && geometry.scale === drag.base.scale) return;
      const bounds = fit(box, viewport(), drag.base);
      if (resizing) {
        geometry.scale = clamp(bounds.scale + (dx + dy) / (box.width + box.height), 0.45, 1);
        const next = fit(box, viewport(), geometry);
        geometry.x = next.freeX ? clamp(bounds.left / next.freeX, 0, 1) : drag.base.x;
        geometry.y = next.freeY ? clamp(bounds.top / next.freeY, 0, 1) : drag.base.y;
      } else {
        geometry.x = bounds.freeX ? clamp((bounds.left + dx) / bounds.freeX, 0, 1) : drag.base.x;
        geometry.y = bounds.freeY ? clamp((bounds.top + dy) / bounds.freeY, 0, 1) : drag.base.y;
      }
      validate();
    }, { signal });
    for (const eventName of ["pointercancel", "pointerup", "lostpointercapture"] as const) {
      element.addEventListener(eventName, (event) => {
        if (drag?.id !== event.pointerId) return;
        drag = undefined;
        sample();
      }, { signal });
    }
    element.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
    }, { signal });
  }

  function release() {
    if (disposed) return;
    disposed = true;
    lifetime.abort();
    drag = undefined;
    move.remove();
    resize.remove();
    style.remove();
    root.removeAttribute(attribute);
    for (const key of ["top", "left", "width", "height", "scale"]) root.style.removeProperty(`--deckfloat-${key}`);
  }
  function validate() {
    try {
      paint();
    } catch {
      release();
      fail(4);
    }
  }
  try {
    root.setAttribute(attribute, "");
    doc.head.append(style);
    root.append(move, resize);
    win.addEventListener("resize", () => {
      validate();
      if (!disposed) sample();
    }, { signal });
    validate();
    if (!disposed) sample();
  } catch (error) {
    release();
    throw error;
  }
  return release;
}
