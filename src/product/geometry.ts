import { translator } from "./i18n.ts";
import type { Locale } from "./i18n.ts";
import { clamp } from "../layout/geometry.ts";
import { avoidSidebars } from "./avoidance.ts";
import type { Rect } from "./avoidance.ts";
import { viewportFrame } from "./settings.ts";
import type { Frame } from "./settings.ts";

export function bindGeometry(options: {
  controls: HTMLElement;
  panel: HTMLElement;
  frame: Frame;
  minimum: { width: number; height: number };
  reserveBottom?: number;
  obstacles?: () => Rect[];
  resize: (box: ReturnType<typeof viewportFrame>) => void;
  report: (frame: Frame) => void;
  fail: () => void;
  settled: () => void;
  signal: AbortSignal;
}) {
  const { panel, controls, resize, report, signal, minimum, fail, settled } = options;
  const doc = panel.ownerDocument;
  const vw = () => ({ width: doc.documentElement.clientWidth, height: Math.max(1, doc.documentElement.clientHeight - (options.reserveBottom ?? 0)) });
  let frame = options.frame;
  let drag: { id: number; x: number; y: number; mode: string; base: Frame; start: Rect } | undefined;
  let last: Rect | undefined;
  const desired = () => { const size=vw(); const base=viewportFrame(frame,size,minimum); return options.obstacles?avoidSidebars(base,size,options.obstacles(),minimum):base; };

  function paint(): boolean {
    const expected = desired();
    last = expected;
    resize(expected);
    const actual = panel.getBoundingClientRect();
    if ([actual.left - expected.left, actual.top - expected.top,
      actual.width - expected.width, actual.height - expected.height].some(delta => Math.abs(delta) > 3)) {
      fail();
      return false;
    }
    return true;
  }

  function start(event: PointerEvent) {
    if (!event.isTrusted || !event.isPrimary || event.button !== 0 || drag) return;
    const button = (event.target as HTMLElement).closest<HTMLElement>("[data-df-edge]");
    if (!button || !controls.contains(button)) return;
    event.preventDefault();
    event.stopPropagation();
    try { button.setPointerCapture(event.pointerId); } catch { return; }
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, base: frame, start: desired(), mode: button.dataset.dfEdge! };
  }

  function move(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (drag.base === frame && Math.hypot(dx, dy) < 4) return;
    const size = vw();
    const startBox = drag.start;
    const width = drag.mode === "width" ? clamp(startBox.width + dx, Math.min(minimum.width, size.width), size.width) : drag.base.width;
    const height = drag.mode === "height" ? clamp(startBox.height + dy, Math.min(minimum.height, size.height), size.height) : drag.base.height;
    const next = viewportFrame({ ...drag.base, width, height }, size, minimum);
    const targetX = startBox.left + (drag.mode === "move" ? dx : 0);
    const targetY = startBox.top + (drag.mode === "move" ? dy : 0);
    const x = drag.mode === "height" ? drag.base.x : clamp(targetX / Math.max(1, size.width - next.width), 0, 1);
    const y = drag.mode === "width" ? drag.base.y : clamp(targetY / Math.max(1, size.height - next.height), 0, 1);
    frame = { x, y, width, height };
    paint();
  }

  function stop(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return;
    const changed = drag.base !== frame;
    drag = undefined;
    if (changed) {
      report(frame);
      settled();
    }
  }

  controls.addEventListener("pointerdown", start, { signal });
  controls.addEventListener("pointermove", move, { signal });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const) controls.addEventListener(name, stop, { signal });
  const paintSettled = () => {
    const passed = paint();
    if (passed) settled();
    return passed;
  };
  doc.defaultView?.addEventListener("resize", paintSettled, { signal });
  // Only while a keyboard session exists; no per-frame scanning, and no writes
  // when geometry has not changed. Never persist the temporary displacement.
  if(options.obstacles && doc.defaultView) {
    const win=doc.defaultView;
    const timer=win.setInterval(()=>{ if(drag||signal.aborted) return; const next=desired(); if(!last||(['left','top','width','height'] as const).some(k=>Math.abs(next[k]-last![k])>0.5)) paintSettled(); },100);
    signal.addEventListener('abort',()=>win.clearInterval(timer),{once:true});
  }
  return paintSettled();
}

export function makeEdges(doc: Document,locale?:Locale) {
  const tr=translator(locale);
  const controls = doc.createElement("div");
  controls.className = "df-edges";
  for (const [edge, label] of [["move", "拖动"], ["width", "调宽"], ["height", "调高"]]) {
    const button = doc.createElement("button");
    button.type = "button";
    button.tabIndex = -1;
    button.dataset.dfEdge = edge;
    button.textContent = tr(label);
    controls.append(button);
  }
  return controls;
}
