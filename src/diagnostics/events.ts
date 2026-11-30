export function observeTouch(root: HTMLElement, signal: AbortSignal, report: (value: string) => void, trace: (event: "touch" | "focus", result: number) => void) {
  const document = root.ownerDocument;
  const nav = root.closest('[id="virtual keyboard"]');
  let inside = 0;
  let outside = 0;
  let mismatch = 0;
  let focusIn = 0;
  let focusOut = 0;
  let windowBlur = 0;
  const render = () => report(
    `区域内 ${inside} · 区域外 ${outside} · 命中差异 ${mismatch} · 焦点进入/离开 ${focusIn}/${focusOut} · 窗口失焦 ${windowBlur}`,
  );
  document.addEventListener("pointerdown", (event) => {
    if (!event.isTrusted || !event.isPrimary) return;
    const rect = root.getBoundingClientRect();
    const inRect = event.clientX >= rect.left && event.clientX < rect.right &&
      event.clientY >= rect.top && event.clientY < rect.bottom;
    const path = event.composedPath();
    const inPath = path.includes(root);
    const navHit = nav !== null && path.includes(nav);
    const keyHit = inPath && path.some(node => (node as Element).hasAttribute?.("data-key"));
    if (inRect) inside++;
    else outside++;
    if (inRect !== inPath) mismatch++;
    trace("touch", (inRect ? 1 : 0) + (inPath ? 2 : 0) + (event.pointerType === "touch" ? 4 : 0) +
      (navHit ? 8 : 0) + (keyHit ? 16 : 0));
    render();
  }, { capture: true, passive: true, signal });
  document.addEventListener("focusin", () => {
    focusIn++;
    trace("focus", 1);
    render();
  }, { capture: true, passive: true, signal });
  document.addEventListener("focusout", () => {
    focusOut++;
    trace("focus", 2);
    render();
  }, { capture: true, passive: true, signal });
  document.defaultView?.addEventListener("blur", () => {
    windowBlur++;
    trace("focus", 3);
    render();
  }, { passive: true, signal });
  render();
}
