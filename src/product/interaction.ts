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


// Closing the native keyboard can synchronously remove its DOM and route the
// next compatibility mouse event to the underlying Steam/game surface.
// Keep the surface alive until the original gesture has drained. The fallback
// covers CEF builds that omit click, without a persistent input-blocking layer.
export function bindDismissTap(button:HTMLButtonElement,signal:AbortSignal,ready:()=>boolean,dismiss:()=>void) {
  const doc=button.ownerDocument,win=doc.defaultView!;
  let press:{id:number;x:number;y:number}|undefined;
  let pending:{x:number;y:number}|undefined;
  let timer:number|undefined;
  function cancel() {
    press=undefined;pending=undefined;
    if(timer!==undefined)win.clearTimeout(timer);
    timer=undefined;
  }
  function schedule(delay:number) {
    if(timer!==undefined)win.clearTimeout(timer);
    timer=win.setTimeout(()=>{
      const armed=!!pending;
      cancel();
      if(armed&&!signal.aborted&&button.isConnected&&ready())dismiss();
    },delay);
  }
  button.addEventListener("pointerdown",e=>{
    cancel();
    if(e.isTrusted&&e.isPrimary&&e.button===0&&ready())press={id:e.pointerId,x:e.clientX,y:e.clientY};
  },{signal});
  button.addEventListener("pointercancel",cancel,{signal});
  button.addEventListener("pointerup",e=>{
    const start=press;press=undefined;
    if(!start||!e.isTrusted||e.pointerId!==start.id||!ready()||Math.hypot(e.clientX-start.x,e.clientY-start.y)>12)return;
    const r=button.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom)return;
    e.preventDefault();
    pending={x:e.clientX,y:e.clientY};
    schedule(350);
  },{signal});
  // A fresh, deliberate gesture elsewhere must not be swallowed or followed
  // by a stale deferred close. Compatibility mouse events lack a new pointerdown.
  win.addEventListener("pointerdown",e=>{
    if(e.isTrusted&&pending)cancel();
  },{capture:true,signal});
  win.addEventListener("click",e=>{
    if(!pending||!e.isTrusted)return;
    if(!e.composedPath().includes(button)&&Math.hypot(e.clientX-pending.x,e.clientY-pending.y)>16)return;
    e.preventDefault();e.stopImmediatePropagation();
    // Complete the native event dispatch before asking Steam to hide.
    schedule(40);
  },{capture:true,signal});
  signal.addEventListener("abort",cancel,{once:true});
  win.addEventListener("pagehide",cancel,{signal});
}
