import { translate } from "../../product/i18n.ts";
import { mountProduct } from "../../product/panel.ts";
import type { Product } from "../../product/panel.ts";
import type { CompositionSession } from "../../product/composition.ts";
import { bindTarget } from "../../product/target.ts";
import { openMenu, insideMenu } from "./sidebars.ts";
import { keyboardRoot, nonSecretTarget, submitSample } from "./contract.ts";
import type { Owner, SteamHost } from "./contract.ts";
import { createLog, rectNumbers } from "../../diagnostics/log.ts";
import { peelInPageBackdrop } from "./presentation.ts";
import type { ClassLookup } from "./presentation.ts";
import { observeTouch } from "../../diagnostics/events.ts";
import { controlStyle, floatKeyboard, isolateControl } from "../../layout/float.ts";

export type Probe = "geometry" | "routing" | "unicode" | "presentation" | "logging";
type Options = Partial<Record<Probe, boolean>>;
type Report = { session: string; geometry: string; routing: string; unicode: string; presentation: string; product: string };
const idleReport: Report = { session: "等待原生键盘", geometry: "—", routing: "—", unicode: "—", presentation: "—", product: "—" };

export function createProbes(host: SteamHost, lookup?: ClassLookup) {
  let options: Options = {};
  let product: Product | undefined;
  const lifecycle = new AbortController();
  const log = createLog();
  let nativeSuspended = false;
  let previousOwner: Owner | undefined;
  let recordingEpoch = 0;
  const parked = new WeakSet<Document>();
  let rejected = new WeakSet<HTMLElement>();
  let report = idleReport;
  let stopped = false;
  let pending: number | undefined;
  let transientUntil = 0;
  let sessionNumber = 0;
  let session: ReturnType<typeof startSession> | undefined;
  let retained: {state:CompositionSession;owner:Owner;app:number|undefined;menu:number|undefined;timer:number;closed:boolean}|undefined;
  const handoffMs=900;
  let wakeEpoch=0;
  const wakeTimers=new Set<number>();
  function cancelAutoOpen() { wakeEpoch++; for(const timer of wakeTimers)host.clearTimeout(timer);wakeTimers.clear(); }
  const closing=new Map<HTMLElement,{owner:Owner;manager:Owner['VirtualKeyboardManager'];stop:()=>void}>();
  const observers = new Map<Document, { observer: MutationObserver; lifetime: AbortController }>();
  type ObserverWindow = Window & { MutationObserver: typeof MutationObserver };
  const subscribers = new Set<() => void>();
  const submitted = new WeakSet<HTMLElement>();
  const registrations: Array<{ unregister(): void }> = [];

  function update(patch: Partial<Report>) {
    if (Object.entries(patch).every(([key, value]) => report[key as keyof Report] === value)) return;
    report = { ...report, ...patch };
    for (const listener of subscribers) listener();
  }

  const current = () => session?.number ?? 0;

  const active = (settings: Options, feature: Product | undefined) =>
    Object.values(settings).some(Boolean) || feature?.settings.enabled === true;

  function invalidate() {
    session?.disarm();
    schedule();
  }

  function schedule() {
    if (stopped || pending !== undefined || !active(options, product)) return;
    pending = host.setTimeout(() => {
      pending = undefined;
      reconcile();
    });
  }

  function isOpen(owner: Owner) {
    return owner.VirtualKeyboardManager?.IsShowingVirtualKeyboard?.Value === true;
  }

  function getOwner() {
    return host.SteamUIStore?.ActiveWindowInstance;
  }
  function dropRetained(warm=false) {
    const old=retained; retained=undefined;
    if(!old) return;
    host.clearTimeout(old.timer);
    const work=old.state.close(warm);
    void work?.catch(()=>{});
  }
  function compatibleApp(app:number|undefined, owner:Owner) {
    const next=owner.MainRunningAppID;
    return !app||!next||app===next;
  }
  function transitionEvidence(owner:Owner,menu:number|undefined) {
    const next=getOwner();
    return !!(next&&next!==owner) || openMenu(host,owner)!==menu;
  }
  function parkComposition(reason:number,closed=false) {
    const old=session;
    if(!old) return;
    const app=old.appAtMount,menu=old.lastMenu();
    const carry=endSession(reason,true);
    if(!carry) return;
    dropRetained();
    const timer=host.setTimeout(()=>{dropRetained(closed);schedule();},handoffMs);
    retained={state:carry,owner:old.owner,app,menu,timer,closed};
  }

  // Steam can report IsShowing=false before React removes the grid. The
  // custom view is gone immediately, but revealing its native replacement
  // at that point would paint the original keyboard for a frame.
  function guardClosing(root:HTMLElement,owner:Owner) {
    if(!root.isConnected||!root.hasAttribute("data-df-owned-hidden")||closing.has(root))return;
    const doc=root.ownerDocument,manager=owner.VirtualKeyboardManager;
    if(!doc.head||!manager)return;
    const style=doc.createElement("style");
    style.textContent="[data-df-closing-native], [data-df-closing-native] * { visibility:hidden!important; pointer-events:none!important; }";
    let subscription:ReturnType<NonNullable<NonNullable<typeof manager.IsShowingVirtualKeyboard>["Subscribe"]>>|undefined;
    const stop=()=>{
      closing.delete(root);
      root.removeAttribute("data-df-closing-native");style.remove();
      try{subscription?.Unsubscribe();}catch{/* stale CEF manager */}
    };
    try {
      root.setAttribute("data-df-closing-native","");
      doc.head.append(style);
      closing.set(root,{owner,manager,stop});
      subscription=manager.IsShowingVirtualKeyboard?.Subscribe?.(open=>{
        if(open&&!stopped) {
          // Reconcile synchronously on a reused grid. No intermediate paint
          // between the closing guard and a new custom session.
          try{reconcile();}catch{stop();}
        } else schedule();
      });
    }catch{stop();}
  }
  function sweepClosing(documents?:Set<Document>,force=false) {
    for(const [root,guard] of closing) {
      try {
        if(force||!root.isConnected||parked.has(root.ownerDocument)||
          (documents&&!documents.has(root.ownerDocument))||
          guard.manager!==guard.owner.VirtualKeyboardManager||isOpen(guard.owner))guard.stop();
      }catch{guard.stop();}
    }
  }

  // Fast-track a recognized keyboard before the next paint, never unknown structures.
  function fastMount(doc?: Document): boolean {
    if (stopped || session || nativeSuspended || !product?.settings.enabled ||
        product.settings.layout !== "t9" || options.geometry || options.unicode) return false;
    try {
      const candidate = getOwner();
      const targetDoc = candidate?.BrowserWindow?.document;
      if (!candidate || !targetDoc || (doc && targetDoc !== doc) || !isOpen(candidate) || parked.has(targetDoc)) return false;
      const root = keyboardRoot(targetDoc);
      if (!root || rejected.has(root)) return false;
      if (pending !== undefined) host.clearTimeout(pending);
      pending = undefined;
      reconcile();
      return true;
    } catch { return false; }
  }

  function reconcile() {
    try {
      const owner = getOwner();
      if (previousOwner !== owner) {
        log.record(current(), "window", owner ? 1 : 0);
        previousOwner = owner;
      }
      const documents = new Set([host.document]);
      for (const instance of [owner, ...(host.SteamUIStore?.WindowStore?.SteamUIWindows ?? [])]) {
        try {
          const doc = instance?.BrowserWindow?.document;
          if (doc?.defaultView) documents.add(doc);
        } catch {
          // The native window can close while the registry updates.
        }
      }
      for (const doc of documents) {
        if (observers.has(doc) || !doc.documentElement) continue;
        const win = doc.defaultView as ObserverWindow;
        const observer = new win.MutationObserver(() => {
          if (!fastMount(doc)) schedule();
        });
        observer.observe(doc.documentElement, { childList: true, subtree: true, attributes: true,
          attributeFilter: ["hidden", "aria-hidden", "id", "role"] });
        const docLifetime = new AbortController();
        observeDocument(doc, docLifetime.signal);
        observers.set(doc, { observer, lifetime: docLifetime });
      }
      for (const [doc, { observer, lifetime }] of observers) {
        if (documents.has(doc)) continue;
        observer.disconnect();
        lifetime.abort();
        observers.delete(doc);
      }

      sweepClosing(documents);
      const doc = owner?.BrowserWindow?.document;
      const open = Boolean(owner && !nativeSuspended && doc && !parked.has(doc) && isOpen(owner));
      const root = open && doc ? keyboardRoot(doc) : undefined;
      let transfer:CompositionSession|undefined;
      if (session && (!root || session.root !== root || session.owner !== owner ||
        session.manager !== owner?.VirtualKeyboardManager || (owner&&!compatibleApp(session.appAtMount,owner)))) {
        const transient = !nativeSuspended && session.root.isConnected && isOpen(session.owner) &&
          (!owner || (owner === session.owner && !root && session.manager === owner.VirtualKeyboardManager));
        if (transient) {
          const now = host.performance.now();
          if (!transientUntil) transientUntil = now + 150;
          if (now < transientUntil) {
            if (pending === undefined) pending = host.setTimeout(() => { pending = undefined; reconcile(); }, Math.ceil(transientUntil - now));
            return;
          }
        }
        transientUntil = 0;
        // A confirmed new native keyboard in the active document is the only
        // eligible destination. Never retain composition across explicit close,
        // suspend, unknown targets, or a different running game.
        const eligible=!!(owner&&root&&product?.settings.layout==="t9"&&!rejected.has(root)&&
          !nativeSuspended&&compatibleApp(session.appAtMount,owner)&&
          bindTarget(host,owner,root).read());
        const reason=session.owner !== owner ? 2 : !open ? 1 : root ? 3 : 4;
        if(eligible) transfer=endSession(reason,true);
        else if(!nativeSuspended&&product?.settings.layout==="t9"&&
          (!owner||compatibleApp(session.appAtMount,owner))&&
          (isOpen(session.owner)||transitionEvidence(session.owner,session.lastMenu()))) parkComposition(reason,!isOpen(session.owner));
        else endSession(reason);
      } else { transientUntil = 0; session?.observeMenu(); session?.syncBackdrop(); }
      if(retained && (!retained.state.live||nativeSuspended||product?.settings.layout!=="t9"||(owner&&!compatibleApp(retained.app,owner)))) dropRetained();
      if (owner && root && !session && !rejected.has(root)) {
        if(retained) {
          const binding=bindTarget(host,owner,root);
          if(binding.sensitive()) dropRetained();
          const safe=!!binding.read();
          // An explicit close followed by a fresh open on the original target is not a handoff.
          if(retained) {
            const changed=owner!==retained.owner||openMenu(host,owner)!==retained.menu;
            if(safe && (!retained.closed||changed)) { host.clearTimeout(retained.timer);transfer=retained.state;retained=undefined; }
            else if(!safe) { update({session:"等待有效输入目标"}); return; }
            else dropRetained();
          }
        }
        try {
          session = startSession(owner, root,transfer);
        } catch {
          const work=transfer?.close();void work?.catch(()=>{});
          rejected.add(root);
          log.record(sessionNumber, "exception", 1);
          update({ session: "会话探针初始化失败，已恢复" });
        }
      }
      if (!session && !root) {
        const waiting = open ? "已唤起，结构未匹配" : "等待原生键盘";
        if (open && report.session !== waiting) log.record(0, "contract", 1);
        update({ session: waiting });
      }
    } catch {
      log.record(current(), "exception", 1);
      endSession(6);
      dropRetained();
      update({ session: "原生接口读取失败" });
    }
  }

  function endSession(reason: number,transfer=false) {
    const previous = session;
    session = undefined;
    transientUntil = 0;
    if (!previous) return;
    log.record(previous.number, "detach", reason);
    let warm = false;
    try { warm = reason === 1 && !isOpen(previous.owner); } catch { /* closed window: stop immediately */ }
    // Only normal native close / closed-source handoff. A deliberate native
    // fallback, setting change or unload must restore the original immediately.
    if(reason>=1&&reason<=4) {
      try{if(!isOpen(previous.owner))guardClosing(previous.root,previous.owner);}catch{/* native window gone */}
    }
    return previous.stop(warm,transfer);
  }

  // Supplemental wake-up for ordinary editable Steam UI fields. The game
  // surface has no DOM input target and must never be guessed from a tap.
  function observeAutoOpen(doc:Document,signal:AbortSignal) {
    let press:{field:HTMLInputElement|HTMLTextAreaElement;id:number;x:number;y:number;epoch:number;owner:Owner}|undefined;
    let released:typeof press;
    function allowed(field:Element|null):field is HTMLInputElement|HTMLTextAreaElement {
      if(!nonSecretTarget(field)||field.ownerDocument!==doc||!field.isConnected)return false;
      if(field.closest('[inert],[aria-disabled="true"],[id="virtual keyboard"],.df-t9,.df-native-edge'))return false;
      if(field.matches('[inputmode="none"],#df-token-entry,[autocomplete="current-password"],[autocomplete="new-password"],[autocomplete="one-time-code"]'))return false;
      const css=doc.defaultView?.getComputedStyle(field);
      return !!css&&css.visibility==="visible"&&css.display!=="none"&&
        !["disc","circle","square"].includes(css.getPropertyValue("-webkit-text-security"))&&field.getClientRects().length>0;
    }
    function activeOwner(field:Element) {
      if(stopped||signal.aborted||nativeSuspended||parked.has(doc)||!product?.settings.enabled||
        product.settings.autoOpen===false||options.geometry||options.unicode)return;
      const owner=getOwner();
      if(!owner||owner.BrowserWindow?.document!==doc)return;
      if(["/keyboard","/gameapiosk"].includes(owner.History?.location?.pathname??""))return;
      const menu=openMenu(host,owner);
      if(menu!==0&&(!(menu===1||menu===2)||!insideMenu(doc,field,menu)))return;
      const manager=owner.VirtualKeyboardManager;
      if(manager?.IsShowingVirtualKeyboard?.Value!==false||typeof manager.SetVirtualKeyboardVisible!=="function")return;
      return owner;
    }
    function fieldAt(event:Event) {
      return event.composedPath().find(node=>node&&typeof (node as Element).matches==="function"&&nonSecretTarget(node as Element)) as HTMLInputElement|HTMLTextAreaElement|undefined;
    }
    doc.addEventListener("pointerdown",event=>{
      press=undefined;released=undefined;
      if(!event.isTrusted||!event.isPrimary||event.button!==0)return;
      const field=fieldAt(event);
      if(!field||!allowed(field))return;
      const owner=activeOwner(field);
      if(!owner)return;
      press={field,id:event.pointerId,x:event.clientX,y:event.clientY,epoch:wakeEpoch,owner};
    },{signal,capture:true});
    doc.addEventListener("pointercancel",()=>{press=undefined;released=undefined;},{signal,capture:true});
    doc.addEventListener("pointerup",event=>{
      const start=press;press=undefined;released=undefined;
      if(!start||!event.isTrusted||start.id!==event.pointerId||fieldAt(event)!==start.field||
        Math.hypot(event.clientX-start.x,event.clientY-start.y)>12)return;
      released=start;
    },{signal,capture:true});
    doc.addEventListener("click",event=>{
      const tap=released;released=undefined;
      if(!tap||!event.isTrusted||fieldAt(event)!==tap.field||tap.epoch!==wakeEpoch)return;
      // Let native handlers and focus settle first. Any native open/dismiss
      // notification invalidates this single request. Never retry on focus.
      cancelAutoOpen();
      const epoch=wakeEpoch,manager=tap.owner.VirtualKeyboardManager;
      const timer=host.setTimeout(()=>{
        wakeTimers.delete(timer);
        try {
          if(epoch!==wakeEpoch||!allowed(tap.field)||!doc.hasFocus()||doc.activeElement!==tap.field||
            activeOwner(tap.field)!==tap.owner||tap.owner.VirtualKeyboardManager!==manager)return;
          manager?.SetVirtualKeyboardVisible?.();
          fastMount(doc);
        }catch{/* Unknown Steam interface: preserve native/manual behavior. */}
      },100);
      wakeTimers.add(timer);
    },{signal,capture:true});
    signal.addEventListener("abort",cancelAutoOpen,{once:true});
  }

  function observeDocument(doc: Document, signal: AbortSignal) {
    observeAutoOpen(doc,signal);
    const win = doc.defaultView;
    const park = () => {
      if (parked.has(doc)) return;
      parked.add(doc);
      cancelAutoOpen();
      log.record(current(), "power", 3);
      if (session?.root.ownerDocument === doc) endSession(7);
      sweepClosing();
      schedule();
    };
    const wake = () => {
      parked.delete(doc);
      log.record(current(), "power", 4);
      invalidate();
    };
    win?.addEventListener("pagehide", park, { signal });
    win?.addEventListener("pageshow", wake, { signal });
    doc.addEventListener("freeze", park, { signal });
    doc.addEventListener("resume", wake, { signal });
  }

  function startSession(owner: Owner, root: HTMLElement, transferred?:CompositionSession) {
    const doc = root.ownerDocument;
    const win = doc.defaultView!;
    const manager = owner.VirtualKeyboardManager;
    let stableMenu=openMenu(host,owner);
    const appAtMount=owner.MainRunningAppID;
    const lifetime = new AbortController();
    const { signal } = lifetime;
    const cleanup: Array<() => void> = [() => lifetime.abort()];
    let keepWarm = false;
    let keepComposition=false;
    const rectLabel = () => {
      const rect = root.getBoundingClientRect();
      const { clientWidth, clientHeight } = doc.documentElement;
      return `${Math.round(rect.width)}×${Math.round(rect.height)} / ${clientWidth}×${clientHeight} CSS px · DPR ${win.devicePixelRatio}`;
    };
    const number = ++sessionNumber;
    log.record(number, "attach", 0);
    log.record(number, "nativeRect", 0, rectNumbers(root));
    update({ ...idleReport, session: `会话 ${number} · ${rectLabel()}` });

    let mounted: ReturnType<typeof mountProduct> | undefined;
    let explicitDismiss=false;
    function dismiss() {
      if(session?.number!==number||getOwner()!==owner||owner.VirtualKeyboardManager!==manager||!isOpen(owner)||!root.isConnected||typeof manager?.SetVirtualKeyboardHidden!=="function")return false;
      cancelAutoOpen();explicitDismiss=true;
      try { manager.SetVirtualKeyboardHidden(); }
      catch {explicitDismiss=false;return false;}
      if(!isOpen(owner)&&session?.number===number)endSession(1);
      dropRetained(true);
      return true;
    }
    let armedTarget: Element | null | undefined;
    let armedRoute: string | undefined;
    let armedApp: number | undefined;
    let armedRef: object | null | undefined;
    let used = submitted.has(root);
    let button: HTMLButtonElement | undefined;
    function disarm() {
      mounted?.invalidate();
      if (armedTarget !== undefined) log.record(number, "unicode", 5);
      armedTarget = undefined;
      armedRoute = undefined;
      armedApp = undefined;
      armedRef = undefined;
      if (button && !used) button.textContent = translate(product?.settings.locale,"准备 Unicode");
    }

    try {
      if (options.presentation) {
        const patch = peelInPageBackdrop(root, lookup);
        if (patch) {
          cleanup.push(patch.stop);
          log.record(number, "positionerBefore", 0, patch.before);
          log.record(number, "positionerAfter", 0, rectNumbers(patch.positioner));
        }
        log.record(number, "backdrop", patch ? 1 : 2);
        update({ presentation: patch ? "已隐藏网页背景并解除网页占位" : "未匹配网页 Positioner，保留原状" });
      }
      if (product?.settings.enabled && !options.geometry && !options.unicode) {
        const mountedLayout=product.settings.layout;
        const mountedProduct:Product={...product,save(frame){
          // Geometry persists immediately. Keep the controller snapshot aligned
          // with the live frame, so finishing an edit is not a layout reset.
          if(!product||product.settings.layout!==mountedLayout||session?.number!==number)return;
          product.settings={...product.settings,[mountedLayout]:frame};
          product.save(frame);
        }};
        mounted = mountProduct(host, owner, root, mountedProduct, value => update({ product: value }),
          (event, result, metrics) => log.record(number, event, result, metrics),lookup,transferred,dismiss);
        cleanup.push(() => mounted?.release(keepWarm,keepComposition));
      } else if (product?.settings.enabled) {
        update({ product: "A/C 诊断期间使用原生会话" });
      }
      if (options.geometry) {
        const original = rectLabel();
        let rejected = false;
        const stopFloat = floatKeyboard(root, (reason) => {
          rejected = true;
          log.record(number, "rollback", reason);
          update({ geometry: "几何或中心命中不匹配，已恢复" });
        }, () => log.record(number, "floatedRect", 0, rectNumbers(root)),product?.settings.locale);
        cleanup.push(stopFloat);
        if (!rejected) update({ geometry: `${original} → ${rectLabel()}` });
      }
      if (options.routing || options.logging) observeTouch(root, signal, (routing) => { if (options.routing) update({ routing }); },
        (event, result) => log.record(number, event, result));
      const visibility = manager?.IsShowingVirtualKeyboard?.Subscribe?.((open) => {
        log.record(number, "request", open ? 4 : 5);
        if (!open) {
          submitted.delete(root);
          if (session?.number === number) {
            // A visibility loss can precede the destination CEF window. Park
            // briefly only if the menu or owner actually changed.
            // Visibility can flip before the focus/menu signal. Retain a ready
            // engine briefly; explicit dismissal or expiry clears it.
            if(explicitDismiss){endSession(1);dropRetained(true);}
            else if(product?.settings.layout==="t9") parkComposition(1,true);
            else endSession(1);
          }
        }
        invalidate();
      });
      if (visibility) cleanup.push(() => visibility.Unsubscribe());
      const target = manager?.OnActiveElementChanged?.Register?.(() => {
        log.record(number, "focus", 4);
        disarm();
      });
      if (target) cleanup.push(() => target.Unregister());
      const unlisten = owner.History?.listen?.(invalidate);
      if (typeof unlisten === "function") cleanup.push(unlisten);
      win.addEventListener("blur", disarm, { signal });
      doc.addEventListener("focusin", disarm, { signal, capture: true });
      doc.addEventListener("focusout", disarm, { signal, capture: true });

      if (options.unicode) {
        if (used) {
          update({ unicode: "本次键盘会话的样本按钮已使用" });
        } else if (typeof manager?.HandleVirtualKeyDown !== "function") {
          log.record(number, "unicode", 6);
          update({ unicode: "原生提交接口不可用" });
        } else {
          button = doc.createElement("button");
          button.type = "button";
          button.tabIndex = -1;
          button.textContent = translate(product?.settings.locale,"准备 Unicode");
          button.style.cssText = `${controlStyle};right:0;top:0`;
          const control = button;
          isolateControl(control, signal);
          doc.addEventListener("pointerdown", (event) => {
            if (!event.composedPath().includes(control)) disarm();
          }, { signal, capture: true, passive: true });
          control.addEventListener("pointerdown", (event) => {
            event.preventDefault();
            event.stopPropagation();
          }, { signal });
          control.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!event.isTrusted || used || (event.detail < 1 && !("pointerType" in event && event.pointerType === "touch"))) return;
            function valid() {
              const route = owner.History?.location?.pathname;
              return session?.root === root && getOwner() === owner && owner.VirtualKeyboardManager === manager &&
                isOpen(owner) && owner.MenuStore?.GetOpenSideMenu?.() === 0 &&
                doc.hasFocus() && keyboardRoot(doc) === root &&
                (nonSecretTarget(doc.activeElement) ||
                  (route === "/keyboard" && Number(owner.MainRunningAppID) > 0 &&
                    doc.activeElement === doc.body && !manager?.m_currentVirtualKeyboardRef));
            }
            try {
              if (!valid()) {
                disarm();
                log.record(number, "unicode", 3);
                update({ unicode: "当前焦点或会话条件不满足" });
                return;
              }
              if (armedTarget === undefined) {
                armedTarget = doc.activeElement;
                armedRoute = owner.History?.location?.pathname;
                armedApp = owner.MainRunningAppID;
                armedRef = manager?.m_currentVirtualKeyboardRef;
                log.record(number, "unicode", 1);
                control.textContent = translate(product?.settings.locale,"填入固定样本");
                update({ unicode: "已准备 · 请确认受控测试输入框" });
                return;
              }
              if (armedTarget !== doc.activeElement || armedRoute !== owner.History?.location?.pathname ||
                armedApp !== owner.MainRunningAppID || armedRef !== manager?.m_currentVirtualKeyboardRef) {
                disarm();
                log.record(number, "unicode", 3);
                update({ unicode: "目标已变化，未调用" });
                return;
              }
              used = true;
              submitted.add(root);
              const result = submitSample(manager, root, valid);
              control.remove();
              log.record(number, "unicode", { called: 2, blocked: 3, error: 4 }[result]);
              update({ unicode: { called: "已调用 · 请核对输入框", blocked: "提交已拦截", error: "调用失败" }[result] });
            } catch {
              disarm();
              log.record(number, "exception", 2);
              update({ unicode: "提交能力检查失败" });
            }
          }, { signal });
          root.append(control);
          cleanup.push(() => control.remove());
          update({ unicode: "等待手动准备" });
        }
      }
    } catch (error) {
      releaseAll();
      log.record(number, "rollback", 3);
      throw error;
    }
    function releaseAll(warm = false, transfer = false) {
      const carry=transfer?mounted?.handoff():undefined;
      keepComposition=!!carry;
      keepWarm = warm;
      for (const release of cleanup.splice(0).reverse()) {
        try { release(); } catch { log.record(number, "exception", 3); }
      }
      return carry;
    }
    return { root, owner, manager, appAtMount, lastMenu:()=>stableMenu,
      observeMenu:()=>{const next=openMenu(host,owner);if(next!==undefined&&bindTarget(host,owner,root).read()) stableMenu=next;},
      appearance:(settings:Product['settings'])=>mounted?.appearance(settings),setEditing:(value:boolean)=>mounted?.setEditing(value)??false,syncBackdrop:()=>mounted?.syncBackdrop(),disarm, number, stop: releaseAll };
  }

  function purgeIdle() {
    try { void product?.ime.purgeIdle?.().catch(() => {}); } catch { /* older fixture/host */ }
  }

  function disconnect() {
    cancelAutoOpen();
    sweepClosing(undefined,true);
    if (pending !== undefined) host.clearTimeout(pending);
    pending = undefined;
    for (const { observer, lifetime } of observers.values()) {
      observer.disconnect();
      lifetime.abort();
    }
    previousOwner = undefined;
    nativeSuspended = false;
    observers.clear();
    for (const registration of registrations.splice(0)) {
      try { registration.unregister(); } catch { log.record(0, "exception", 3); }
    }
  }

  function connect() {
    const input = host.SteamClient?.Input;
    const ui = host.SteamClient?.UI;
    const note = (event: "focus" | "request" | "window", result: number) => () => {
      log.record(current(), event, result);
      if(event==="request")cancelAutoOpen();
      if(event==="request"&&result===3&&retained&&!transitionEvidence(retained.owner,retained.menu)) dropRetained(true);
      if (event === "request" && (result === 1 || result === 2) && fastMount()) return;
      invalidate();
    };
    const register = [
      () => host.SteamClient?.System?.RegisterForOnSuspendRequest?.(() => {
        nativeSuspended = true;
        cancelAutoOpen();
        sweepClosing(undefined,true);
        dropRetained();
        purgeIdle();
        log.record(current(), "power", 1);
        endSession(7);
        schedule();
      }),
      () => host.SteamClient?.System?.RegisterForOnResumeFromSuspend?.(() => {
        nativeSuspended = false;
        dropRetained();
        log.record(current(), "power", 2);
        endSession(7);
        invalidate();
      }),
      () => host.SteamClient?.System?.UI?.RegisterForFocusChangeEvents?.(note("focus", 5)),
      () => host.SteamClient?.System?.UI?.RegisterForOverlayGameWindowFocusChanged?.(note("focus", 6)),
      () => ui?.RegisterDesiredSteamUIWindowsChanged?.(note("window", 2)),
      () => input?.RegisterForUserKeyboardMessages?.(note("request", 1)),
      () => input?.RegisterForGameKeyboardMessages?.(note("request", 2)),
      () => input?.RegisterForUserDismissKeyboardMessages?.(note("request", 3)),
    ];
    for (const subscribe of register) {
      try {
        const registration = subscribe();
        if (registration?.unregister) registrations.push(registration);
      } catch { log.record(current(), "exception", 4); }
    }
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    dropRetained();
    endSession(8);
    purgeIdle();
    disconnect();
    lifecycle.abort();
    subscribers.clear();
  }

  host.addEventListener("pagehide", event => {
    if (!event.persisted) stop();
  }, { signal: lifecycle.signal });

  return {
    getDiagnostics: log.snapshot,
    getReport: () => report,
    subscribe(listener: () => void) {
      subscribers.add(listener);
      return () => { subscribers.delete(listener); };
    },
    configure(next: Options, nextProduct?: Product) {
      if (stopped) return;
      const wasEnabled = active(options, product);
      if (Boolean(next.logging) !== log.enabled) {
        log.setEnabled(Boolean(next.logging));
        const epoch = ++recordingEpoch;
        if (next.logging) {
          log.record(current(), "capture", 1);
          void Promise.resolve().then(() => host.SteamClient?.System?.GetSystemInfo?.()).then(info => {
            if (!stopped && log.enabled && epoch === recordingEpoch) log.setSteamBuild(info?.nSteamVersion);
          }).catch(() => {
            if (!stopped && epoch === recordingEpoch) log.record(0, "exception", 5);
          });
        }
      }
      const previous=product;
      const sameCore=!!(session&&previous&&nextProduct&&previous.settings.enabled&&nextProduct.settings.enabled&&
        previous.settings.locale===nextProduct.settings.locale&&previous.settings.layout===nextProduct.settings.layout&&previous.settings.interaction===nextProduct.settings.interaction&&previous.settings.packId===nextProduct.settings.packId&&
        previous.settings.learning===nextProduct.settings.learning&&
        JSON.stringify(previous.settings.native)===JSON.stringify(nextProduct.settings.native)&&JSON.stringify(previous.settings.t9)===JSON.stringify(nextProduct.settings.t9)&&
        (['geometry','routing','unicode','presentation','logging'] as const).every(k=>Boolean(options[k])===Boolean(next[k])));
      const appearanceChanged=previous?.settings.opacity!==nextProduct?.settings.opacity||previous?.settings.autoAvoid!==nextProduct?.settings.autoAvoid||previous?.settings.autoOpen!==nextProduct?.settings.autoOpen;
      const editingChanged=previous?.editing!==nextProduct?.editing;
      cancelAutoOpen();
      options = next;
      product = nextProduct;
      if(sameCore&&session&&(appearanceChanged||editingChanged)) {
        if(!editingChanged||session.setEditing(nextProduct!.editing)) {session.appearance(nextProduct!.settings);return;}
      }
      rejected = new WeakSet();
      sweepClosing(undefined,true);
      dropRetained();
      endSession(5);
      purgeIdle();
      if (!active(next, product)) {
        disconnect();
        update(idleReport);
        return;
      }
      if (!wasEnabled) connect();
      schedule();
    },
    stop,
  };
}
