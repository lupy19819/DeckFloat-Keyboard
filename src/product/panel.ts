import { translator } from "./i18n.ts";
import { bindGeometry, makeEdges } from "./geometry.ts";
import { measureSidebars, openMenu } from "../adapters/steam/sidebars.ts";
import { peelInPageBackdrop, mountWindowOverlay } from "../adapters/steam/presentation.ts";
import type { ClassLookup } from "../adapters/steam/presentation.ts";
import { bindTarget } from "./target.ts";
import { emptyContext, keypad } from "./t9.ts";
import type { Ime } from "./t9.ts";
import { auditKeyCenters, watchGamepad } from "./interaction.ts";
import { packForLayout } from "./languages.ts";
import { applyKey } from "./edit.ts";
import { mountController } from "./controller-view.ts";
import type {LinuxPadRpc} from "./linux-pad.ts";
import { CompositionSession } from "./composition.ts";
import { appearanceAlpha } from "./settings.ts";
import type { Frame, Settings } from "./settings.ts";
import type { Owner, SteamHost } from "../adapters/steam/contract.ts";

export type Product = {
  settings: Settings;
  editing: boolean;
  ime: Ime;
  linuxPad?: LinuxPadRpc;
  save(frame: Frame): void;
  useNative(): void;
  useTouch?(): void;
  setEditing?(value:boolean): void;
};

const fallbackReasons = {
  hit: [1, "部分按键被遮挡，已恢复原生"],
  nativeSize: [2, "原生尺寸不匹配，已恢复"],
  bridge: [3, "文字接口不可用，已恢复原生"],
  target: [4, "输入会话不可确认，已恢复原生"],
  input: [5, "九键输入中断，已恢复原生"],
  missing: [6, "未安装九键运行时，保留原生"],
  init: [7, "九键初始化失败，保留原生"],
  viewport: [8, "可用触控面积不足，已恢复原生"],
  customSize: [9, "九键位置不匹配，已恢复原生"],
  customHit: [10, "九键触控区域不匹配，已恢复原生"],
  gamepad: [11, "已切回原生手柄键盘"],
  mount: [12, "九键面板异常，已恢复原生"],
  submit: [13, "原生文字提交被拦截或失败，已恢复原生"],
  incomplete: [14, "九键运行时不完整或权限不足，保留原生"],
} as const;

const openStates = ["ready", "missing", "incomplete", "permissions", "platform", "unavailable", "cancelled", "failed", "stale"];

const styles = `
[data-df-native] {
  position:fixed!important; inset:var(--df-y) auto auto var(--df-x)!important;
  width:var(--df-w)!important; height:var(--df-h)!important; box-sizing:border-box!important;
  min-width:0!important; max-width:none!important; margin:0!important;
  transform-origin:top left!important; transform:scale(var(--df-sx),var(--df-sy))!important;
  translate:none!important; rotate:none!important; scale:none!important;
  transition:none!important; animation:none!important;
}
[data-df-owned-hidden], [data-df-owned-hidden] * { visibility:hidden!important; pointer-events:none!important; }
.df-native-edge, .df-t9 {
  position:fixed; z-index:6001; box-sizing:border-box;
}
.df-native-edge { pointer-events:none; }
.df-t9 {
  pointer-events:auto; display:flex; flex-direction:column; gap:4px; padding:6px; color:#e8edf3;
  background:rgba(37,42,50,var(--df-alpha,1)); border-radius:12px; border:1px solid rgba(135,147,162,.65); user-select:none;
  box-shadow:0 4px 12px #0004; font:15px system-ui,sans-serif; isolation:isolate; text-shadow:0 1px 2px #000;
}
.df-t9 button, .df-edges button {
  min-height:0; min-width:0; font:inherit; font-weight:500; color:inherit; box-sizing:border-box;
  border:0; border-radius:5px; background:rgba(62,70,82,var(--df-key-alpha,1)); touch-action:manipulation; cursor:pointer; padding:0 2px;
}
.df-t9 button:active, .df-t9 button[aria-pressed=true] { background:#91c8e4; color:#17232e; }
.df-t9 button:disabled { opacity:.45; }
.df-t9 [hidden] { display:none!important; }
.df-starting { position:absolute; inset:0; z-index:2; border-radius:inherit; background:#252a32;
  display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; }
.df-starting button { padding:8px 14px; min-height:36px; }
.df-bar { display:flex; align-items:center; gap:4px; height:28px; flex:none; min-width:0; }
.df-bar button { width:36px; height:28px; font-size:18px; background:rgba(53,59,69,var(--df-key-alpha,1)); }
.df-bar .df-paste { width:44px; font-size:13px; flex:none; }
.df-bar .df-hide { flex:none; width:34px; font-size:20px; }
.df-selection-footer { display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) minmax(0,1.65fr);gap:4px;height:38px;flex:none; }
.df-selection-footer button { font-size:16px; }
.df-selection-footer .df-candidate-edit,.df-selection-footer .df-return-keys { font-size:13px; }
.df-selection-footer .df-return-keys,.df-edges .df-edit-done { background:#3c748a; }
.df-page-number { flex:none;white-space:nowrap;font-size:12px;color:#a9c3d5; }
.df-t9:has(.df-body[data-selecting="true"]) > .df-footer,.df-t9:has(.df-body[data-selecting="true"]) > .df-edges { display:none!important; }
.df-composing { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:#a9c3d5; font-size:13px; padding-left:4px; }
.df-candidates { display:flex; align-items:stretch; gap:3px; height:36px; flex:none; min-width:0; border-bottom:1px solid #505864; padding-bottom:3px; }
.df-words { flex:1; min-width:0; display:flex; gap:4px; overflow-x:auto; overflow-y:hidden; scrollbar-width:none; touch-action:pan-x; align-items:stretch; }
.df-candidates button { min-width:34px; font-size:15px; background:transparent; }
.df-candidates .df-symbol-tab { flex:1; min-width:0; font-size:13px; background:rgba(53,59,69,var(--df-key-alpha,1)); }
.df-candidates .df-symbol-tab[aria-pressed="true"] { color:#a3d9f0; box-shadow:inset 0 -2px #91c8e4; }
.df-words button { flex:0 0 auto; padding-inline:7px; touch-action:pan-x; white-space:nowrap; }
.df-words .df-first { color:#9ad9ef; font-weight:650; }
.df-hint { color:#8994a2; font-size:12px; align-self:center; padding-left:4px; }
.df-body { flex:1; min-height:0; display:grid; grid-template-columns:42px minmax(0,1fr); gap:4px; }
.df-body:not([data-language="中"]), .df-body[data-tools="true"] { grid-template-columns:minmax(0,1fr); }
.df-spell-choices { display:flex; flex-direction:column; gap:2px; overflow:auto; scrollbar-width:none; touch-action:pan-y; min-height:0; background:rgba(48,54,64,var(--df-key-alpha,1)); border-radius:6px; }
.df-spell-choices button { flex:1 0 32px; min-height:32px; font-size:13px; touch-action:pan-y; background:transparent; }
.df-spell-choices[data-composing="true"] button { flex:0 0 32px; }
.df-spell-choices button:first-child { color:#a3d9f0; }
.df-spell-choices span { font-size:11px; text-align:center; padding-top:5px; }
.df-keys { min-width:0; min-height:0; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)) 46px; grid-template-rows:repeat(3,minmax(0,1fr)); gap:4px; }
.df-keys button { font-size:14px; }
.df-keys .df-digit { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:1px; background:rgba(70,79,92,var(--df-key-alpha,1)); }
.df-digit small { font-size:10px; color:#b0b9c4; line-height:1; }
.df-digit span { font-size:15px; font-weight:600; line-height:1.15; }
.df-keys .df-utility { background:rgba(52,60,71,var(--df-key-alpha,1)); }
.df-keys .df-enter { background:#3c748a; font-size:19px; }
.df-keys[data-language=EN][data-english-layout=qwerty] { grid-template-columns:repeat(20,minmax(0,1fr)); grid-template-rows:repeat(3,minmax(0,1fr)); column-gap:2px; }
.df-keys[data-language=EN] button { font-size:14px; }
.df-candidates .df-english-toggle {flex:none;min-width:38px;font-size:12px;background:rgba(53,59,69,var(--df-key-alpha,1));}
.df-keys[data-language="123"] { grid-template-columns:repeat(7,minmax(0,1fr)); }
.df-keys[data-language="符"] { grid-template-columns:repeat(6,minmax(0,1fr)); }
.df-footer { display:grid; grid-template-columns:46px 52px minmax(0,1fr) 46px; gap:4px; height:38px; flex:none; }
.df-footer button { font-size:13px; background:rgba(52,60,71,var(--df-key-alpha,1)); }
.df-footer .df-space { background:rgba(70,81,94,var(--df-key-alpha,1)); }
.df-expanded { min-width:0; min-height:0; display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); grid-auto-rows:minmax(34px,auto); gap:3px; overflow-y:auto; overflow-x:hidden; align-content:start; scrollbar-width:none; touch-action:pan-y; }
.df-expanded > button { min-width:0; overflow-wrap:anywhere; white-space:normal; min-height:34px; font-size:14px; line-height:1.2; padding:3px; touch-action:pan-y; }
.df-expanded .df-first { color:#a3d9f0; }
.df-tools { display:flex; gap:6px; flex-direction:column; justify-content:center; }
.df-tools button { min-height:42px; }
.df-t9 > .df-edges { position:static; display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:4px; pointer-events:auto; flex:none; height:28px; }
.df-t9 > .df-edges button { position:static; min-width:0; min-height:28px; padding:0 3px; font-size:13px; }
.df-t9 > .df-edges .df-edit-done { touch-action:manipulation;background:#3c748a; }
.df-edges { position:absolute; inset:0; pointer-events:none; }
.df-edges button { pointer-events:auto; position:absolute; touch-action:none; color:#e7f6f4; padding-inline:10px; }
.df-native-edge .df-edges { inset:auto 0 -40px; height:36px; display:flex; gap:4px; }
.df-native-edge .df-edges button { position:static; min-height:36px; flex:1; }
`;

export function mountProduct(host: SteamHost, owner: Owner, root: HTMLElement, product: Product,
    reportStatus: (status: string) => void,
    trace: (event: "gamepad" | "keyAudit" | "rimeInit" | "rimeStop" | "productFallback" | "productSubmit" | "compositionReset" | "backdrop",
      result: number, metrics?: number[]) => void, lookup?:ClassLookup, transferred?:CompositionSession, dismiss?:()=>boolean) {
  const tr=translator(product.settings.locale),englishProfile=product.settings.locale==="en";
  const status=(message:string)=>reportStatus(tr(message));
  const doc = root.ownerDocument;
  const nav = root.closest('[id="virtual keyboard"]');
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const style = doc.createElement("style");
  const edges = makeEdges(doc,product.settings.locale);
  const shell = doc.createElement("div");
  const properties = ["x", "y", "w", "h", "sx", "sy"];
  const localIme:Ime={open:async()=>({status:"ready",token:"english-local"}),close:async()=>({status:"closed"}),cancel:async()=>({status:"closed"}),action:async(_token,command)=>({status:"ready",context:{...emptyContext,ok:command!=="back"&&command!=="space"}})};
  const shared=transferred??new CompositionSession(englishProfile?localIme:product.ime);
  let startupTimer: number | undefined;
  let auditFrame: number | undefined;
  const win = doc.defaultView!;
  let stopped = false;
  let restoreBackdrop:(()=>void)|undefined;
  let overlay:ReturnType<typeof mountWindowOverlay>|undefined;
  const syncBackdrop=()=>overlay?.sync();
  let custom = false;
  let captureMode: (()=>void)|undefined;
  let changeEditing: ((value:boolean)=>void)|undefined;
  const setEditing=(value:boolean)=>{if(stopped||!changeEditing)return false;changeEditing(value);return true;};
  let appearanceSettings=product.settings;
  function appearance(settings:Settings) { appearanceSettings=settings; const alpha=appearanceAlpha(settings.opacity); shell.style.setProperty('--df-alpha',String(alpha.panel)); shell.style.setProperty('--df-key-alpha',String(alpha.keys)); }
  let recheck: (() => void) | undefined;

  function observeStop(work: ReturnType<Ime["close"]>) {
    void work.then(result => { if (result.stopped) trace("rimeStop", 1); },
      () => trace("rimeStop", 4));
  }

  function release(keepWarm = false, transfer = false) {
    if (stopped) return;
    stopped = true;
    captureMode?.();
    shared.notify=undefined;shared.fail=undefined;
    lifetime.abort();
    if (startupTimer !== undefined) win.clearTimeout(startupTimer);
    if (auditFrame !== undefined) win.cancelAnimationFrame(auditFrame);
    shell.remove();
    restoreBackdrop?.();
    overlay?.stop();
    style.remove();
    root.removeAttribute("data-df-owned-hidden");
    root.removeAttribute("data-df-native");
    for (const field of properties) root.style.removeProperty(`--df-${field}`);
    if(!transfer) { const work=shared.close(keepWarm); if(work) observeStop(work); }
  }
  function handoff() {
    return !stopped && shared.live && shared.token ? shared : undefined;
  }

  function fallback(reason: keyof typeof fallbackReasons) {
    if (stopped) return;
    const [code, message] = fallbackReasons[reason];
    trace("productFallback", code);
    release();
    status(message);
  }

  function resetComposition(reason: number) {
    if (shared.clearComposition) return;
    shared.generation++;
    shared.clearComposition = true;
    shared.pendingText="";shared.notice="";shared.mode={...shared.mode,englishSequence:"",englishPage:0};
    trace("compositionReset", reason);
    shared.notify?.();
  }
  // A notification alone is not proof that the text recipient changed.
  function invalidate() { recheck?.(); }

  if (!nav) return { release, invalidate, handoff, appearance, syncBackdrop, setEditing };
  const pack = packForLayout(product.settings.layout, product.settings.packId);
  const native = pack.engine === "steam";
  style.textContent = styles;
  const setShellBox = (box: { top: number; left: number; width: number; height: number }) =>
    Object.assign(shell.style, { left: box.left + "px", top: box.top + "px",
      width: box.width + "px", height: box.height + "px" });
  const parent = root.parentElement!;
  const obstacles = () => appearanceSettings.autoAvoid===false?[]:measureSidebars(host,owner,doc,lookup);
  appearance(product.settings);

  function scheduleAudit(panel: HTMLElement, selector: string, kind: number) {
    if (stopped || auditFrame !== undefined) return;
    auditFrame = win.requestAnimationFrame(() => {
      auditFrame = undefined;
      if (!panel.isConnected || openMenu(host,owner) !== 0 || !doc.hasFocus()) return;
      const { checked, missed, clipped } = auditKeyCenters(panel, selector);
      trace("keyAudit", kind, [checked, missed, clipped]);
      if (checked && (missed || clipped)) fallback("hit");
    });
  }

  function shieldControls() {
    for (const name of ["pointerdown", "pointerup", "pointermove", "pointercancel", "mousedown", "mouseup", "touchstart", "touchmove", "touchend", "touchcancel", "click"]) {
      shell.addEventListener(name, event => {
        if (!(event.target as HTMLElement).closest("button")) return;
        if (name === "pointerdown") event.preventDefault();
        event.stopPropagation();
      }, { signal, passive: name.startsWith("touch") });
    }
  }

  try {
    if(!native) {
      overlay=mountWindowOverlay(host,owner,doc,lookup);
      const patch=peelInPageBackdrop(root,lookup);
      restoreBackdrop=patch?.stop;
      trace("backdrop",patch?1:2,patch?[patch.glassCount()]:[]);
    }
    doc.head.append(style);
    if (native) {
      const sourceWidth = root.offsetWidth, sourceHeight = root.offsetHeight;
      shell.className = "df-native-edge";
      if (product.editing) {
        shell.append(edges);
        parent.append(shell);
        shieldControls();
      }
      root.setAttribute("data-df-native", "");
      if (!bindGeometry({ panel: root, controls: edges, frame: product.settings.native,
        minimum: { width: Math.min(570, sourceWidth), height: Math.min(235, sourceHeight) },
        reserveBottom: product.editing ? 40 : 0, obstacles,
        resize(box) {
          const values = [box.left + "px", box.top + "px", sourceWidth + "px", sourceHeight + "px",
            String(box.width / sourceWidth), String(box.height / sourceHeight)];
          properties.forEach((field, index) => root.style.setProperty(`--df-${field}`, values[index]));
          if (product.editing) setShellBox(box);
        }, report: product.save, fail: () => fallback("nativeSize"), signal,
        settled: () => scheduleAudit(root, "[data-key][data-key-row][data-key-col]", 1),
      })) return { release, invalidate, handoff, appearance, syncBackdrop, setEditing };
      if (!product.editing) {
        const selector = "[data-key][data-key-row][data-key-col]";
        const auditNative = () => scheduleAudit(root, selector, 1);
        const observer = new MutationObserver(auditNative);
        observer.observe(root, { childList: true, subtree: true });
        signal.addEventListener("abort", () => observer.disconnect(), { once: true });
        win.addEventListener("focus", auditNative, { signal });
      }
      status("原生布局 · 位置与尺寸已应用");
    } else {
      const target = bindTarget(host, owner, root);
      if (!owner.VirtualKeyboardManager?.HandleVirtualKeyDown) {
        fallback("bridge");
        return { release, invalidate, handoff, appearance, syncBackdrop, setEditing };
      }

      const experimental = product.settings.interaction === "controller";
      let activeTarget: ReturnType<typeof target.read>;
      let controllerTarget: ReturnType<typeof target.read>;
      let controllerView: ReturnType<typeof mountController>|undefined;
      let recipientEpoch=0;
      const auditCustom = () => scheduleAudit(shell, ".df-keys button:not(:disabled),.df-bar button,.df-footer button,.df-edges button,.df-tools button,.df-selection-footer button:not(:disabled),.df-candidates > button:not(:disabled)", 2);
      let checkQueued = false;
      recheck = () => {
        keyUI.stopRepeat();
        if (target.sensitive()) { shared.pendingText=""; keyUI.resetEnglish(); resetComposition(1); }
        const next=target.read();
        if(experimental&&controllerTarget&&target.changed(controllerTarget)){controllerView?.resetLocal();controllerTarget=undefined;}
        if (!next || (activeTarget && !target.matches(activeTarget))) recipientEpoch++;
        if(experimental&&activeTarget&&target.changed(activeTarget)){resetComposition(2);activeTarget=undefined;}
        if (checkQueued) return;
        checkQueued = true;
        win.setTimeout(() => {
          checkQueued = false;
          if (!stopped && target.sensitive()) { shared.pendingText=""; keyUI.resetEnglish(); resetComposition(1); }
        }, 0);
      };
      async function runEngine(command: string) {
        const result = await shared.ime.action(shared.token!, command);
        if (result.stopped) trace("rimeStop", 3);
        return result;
      }
      const chooseKey: Parameters<typeof keypad>[1] = ([, value, action], held) => {
        const snapshot = target.read();
        const plansSubmit = !action || value === "space" || value === "enter" || value === "paste" || (value.startsWith("select ") || value.startsWith("select-space "));
        if (!shared.token || shared.pending >= 24 || stopped || !snapshot || (held && shared.pending)) {
          if (plansSubmit && !stopped) trace("productSubmit", snapshot ? 5 : 2);
          if (target.sensitive()) { shared.pendingText=""; resetComposition(1); }
          if (!snapshot && !stopped) status("等待当前输入框恢复焦点");
          return;
        }
        if (activeTarget && !target.sameRecipient(activeTarget, snapshot)) {recipientEpoch++;if(experimental)resetComposition(2);}
        activeTarget = snapshot;
        const recipientTicket=recipientEpoch;
        status("九键可用 · 使用原生文字会话");
        const ticket = shared.generation;
        let rejectedCommit = false;
        shared.pending++;
        if (shared.pending === 1 || experimental) shared.notify?.();
        shared.queue = shared.queue.then(async () => {
          const recipientCurrent=()=>!stopped&&recipientTicket===recipientEpoch&&target.matches(snapshot);
          const current = () => {
            if (!shared.live || ticket !== shared.generation) return false;
            if(experimental&&!recipientCurrent()){if(!stopped)resetComposition(2);return false;}
            if (!stopped && target.sensitive()) { shared.pendingText=""; resetComposition(1); return false; }
            return true;
          };
          const rejectedSession = () => { if (plansSubmit) trace("productSubmit", 2); };
          if (stopped || !current()) { rejectedSession(); return; }
          if (held && !held()) return;
          if(shared.pendingText) {
            if(!recipientCurrent()) return;
            if(value==="clear"||value==="back") { shared.pendingText=""; shared.notice=""; return; }
            if(value==="enter"||value==="space"||value==="retry") {
              if(target.commit(snapshot,shared.pendingText)!==1) { shared.notice="提交失败，请重试"; return; }
              shared.pendingText=""; shared.notice=""; return;
            }
            shared.notice="有待确认文字，按回车确认或删除取消"; return;
          }
          if(value==="retry") return;
          if(!recipientCurrent() && (plansSubmit || value==="back")) { rejectedSession(); return; }
          shared.notice = "";
          if (shared.clearComposition) {
            const result = await runEngine("clear");
            if (!current()) { rejectedSession(); return; }
            if (result.status !== "ready" || !result.context || result.context.preedit || result.context.commit)
              throw new Error("reset");
            shared.context = result.context;
            shared.clearComposition = false;
          }
          let engineAdvanced = false;
          const result = await applyKey(shared.context, value, action, {
            current,
            action: async command => { const next = await runEngine(command); engineAdvanced = true; return next; },
            paste: () => recipientCurrent() && target.paste(snapshot),
            commit: (text, editing) => {
              if (held && !held()) return true;
              if (!recipientCurrent()) {
                if(!editing && (stopped || !target.sensitive())) { shared.pendingText+=text; return true; }
                return true;
              }
              const code = target.commit(snapshot, text, editing);
              if (!editing || code !== 1) trace("productSubmit", code);
              rejectedCommit = code !== 1;
              return !rejectedCommit;
            },
          });
          if (!result) { rejectedSession(); if (engineAdvanced && ticket === shared.generation) resetComposition(2); }
          if (result && current()) {
            shared.context = result.context;
            shared.notice = shared.pendingText ? "待确认："+shared.pendingText : result.notice;
          }
        }).catch(() => { if(shared.live) { if(shared.fail) shared.fail(rejectedCommit ? "submit" : "input"); else void shared.close()?.catch(()=>{}); } })
          .finally(() => {
            shared.pending--;
            shared.notify?.();
          });
      };
      const keyUI = keypad(doc, chooseKey, () => product.useNative(), signal, () => { if (custom) auditCustom(); },shared.mode,
        {dismiss:typeof owner.VirtualKeyboardManager?.SetVirtualKeyboardHidden==="function"?dismiss:undefined,editing:product.editing,setEditing:product.setEditing,locale:product.settings.locale});

      controllerView = experimental ? mountController(doc, signal, chooseKey, () => {
        if(!custom||stopped||target.sensitive())return false;
        const next=target.read();
        if(controllerTarget&&target.changed(controllerTarget)){controllerView?.resetLocal();controllerTarget=undefined;}
        if(!next)return false;
        if(controllerTarget&&!target.sameRecipient(controllerTarget,next))controllerView?.resetLocal();
        controllerTarget=next;return true;
      }, () => product.useTouch?.(), dismiss,product.settings.locale,host.SteamClient?.Input,product.linuxPad,detail=>{fallback("gamepad");reportStatus(tr("已切回原生手柄键盘")+" · "+detail);}) : undefined;
      captureMode=()=>{shared.mode=keyUI.modeState();};
      shared.notify=()=>{if(!stopped) { const ctx=shared.clearComposition?emptyContext:shared.context; const feedback=shared.clearComposition?"":shared.pendingText?"待确认："+shared.pendingText:shared.notice; keyUI.update(ctx,shared.pending>0,tr(feedback),Boolean(shared.pendingText)); controllerView?.update(ctx,shared.pending,tr(feedback),Boolean(shared.pendingText)); }};
      shared.fail=reason=>fallback(reason);
      doc.addEventListener("pointerdown", event => {
        if (custom && !event.composedPath().includes(shell)) invalidate();
      }, { capture: true, passive: true, signal });

      async function start() {
        const begin = win.performance.now();
        let measured = false;
        const measure = (result: string) => {
          measured = true;
          const elapsed = Math.min(1_000_000, Math.max(0, Math.round(win.performance.now() - begin)));
          trace("rimeInit", openStates.indexOf(result) + 1 || 10, [elapsed]);
        };
        try {
          if(shared.token) {
            if(startupTimer!==undefined) win.clearTimeout(startupTimer);
            loading.remove();shell.removeAttribute("aria-busy");custom=true;
            if(target.sensitive()) resetComposition(1);
            shared.notify?.();auditCustom();status("九键可用 · 已保留输入组合");return;
          }
          shared.startupOwner = Array.from(win.crypto.getRandomValues(new Uint8Array(16)),
            byte => byte.toString(16).padStart(2, "0")).join("");
          const result = await shared.ime.open(product.settings.learning, shared.startupOwner, pack.id);
          if (startupTimer !== undefined) win.clearTimeout(startupTimer);
          measure(result.status === "ready" && !result.token ? "failed" : result.status);
          if (result.stopped) trace("rimeStop", 2);
          if (stopped) {
            if (result.token) observeStop(shared.ime.close(result.token));
            return;
          }
          if (result.status !== "ready" || !result.token) {
            const incomplete = result.status === "incomplete" || result.status === "permissions";
            fallback(result.status === "missing" ? "missing" : incomplete ? "incomplete" : "init");
            return;
          }
          shared.token = result.token;
          loading.remove();
          shell.removeAttribute("aria-busy");
          shared.notify?.();
          custom = true;
          auditCustom();
          status("九键可用 · 使用原生文字会话");
        } catch {
          const reason = measured ? "mount" : "init";
          if (!measured) measure("rpc");
          fallback(reason);
        }
      }
      // Paint the final-sized surface before awaiting RPC. A bounded, user-cancellable loading
      // state prevents native flash during initialization without accepting unready input.
      const loading = doc.createElement("div");
      loading.className = "df-starting";
      loading.setAttribute("role", "status");
      const message = doc.createElement("span");
      message.textContent = tr("正在准备输入法…");
      const nativeButton = doc.createElement("button");
      nativeButton.type = "button";
      nativeButton.tabIndex = -1;
      nativeButton.textContent = tr("使用原生键盘");
      nativeButton.addEventListener("click", event => {
        if (event.isTrusted) fallback("init");
      }, { signal });
      loading.append(message, nativeButton);
      if (doc.documentElement.clientWidth < 300 || doc.documentElement.clientHeight < 272) {
        fallback("viewport");
        return { release, invalidate, handoff, appearance, syncBackdrop, setEditing };
      }
      shell.className = "df-t9";
      shell.setAttribute("aria-label", tr("DeckFloat 九键"));
      // Layout editing replaces the bottom mode row, retaining the composing and candidate rows.
      // Attach both once; switching the edit tools does not rebuild the IME.
      const done=doc.createElement("button");done.type="button";done.tabIndex=-1;done.textContent=tr("完成");done.className="df-edit-done";
      let donePress:{id:number;x:number;y:number}|undefined;
      done.addEventListener("pointerdown",e=>{if(e.isTrusted&&e.isPrimary&&e.button===0)donePress={id:e.pointerId,x:e.clientX,y:e.clientY};},{signal});
      done.addEventListener("pointercancel",()=>{donePress=undefined;},{signal});
      done.addEventListener("pointerup",e=>{const start=donePress;donePress=undefined;if(start&&e.isTrusted&&start.id===e.pointerId&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<=12)product.setEditing?.(false);},{signal});
      done.hidden=!product.setEditing;edges.append(done);
      if(controllerView) shell.append(controllerView.element,edges);
      else shell.append(keyUI.bar, keyUI.candidate, keyUI.body, keyUI.footer, keyUI.selectionFooter, edges);
      changeEditing=value=>{keyUI.stopRepeat();edges.hidden=!value;keyUI.footer.hidden=value;keyUI.setEditing(value);controllerView?.setEditing(value);};
      changeEditing(product.editing);
      parent.append(shell);
      shieldControls();
      if (!bindGeometry({ panel: shell, controls: edges, frame: product.settings.t9,
        minimum: { width: 300, height: 272 }, obstacles, resize: setShellBox, report: product.save,
        fail: () => fallback("customSize"), signal, settled: () => { if (custom) auditCustom(); },
      })) return { release, invalidate, handoff, appearance, syncBackdrop, setEditing };

      const rect = shell.getBoundingClientRect();
      if (!shell.contains(doc.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))) {
        fallback("customHit");
        return { release, invalidate, handoff, appearance, syncBackdrop, setEditing };
      }
      root.setAttribute("data-df-owned-hidden", "");
      shell.setAttribute("aria-busy", "true");
      shell.append(loading);
      startupTimer = win.setTimeout(() => fallback("init"), 5000);
      status("正在准备九键 · 可切回原生");
      void start();
      watchGamepad(nav, signal, (button, phase, fallback) => {
        trace("gamepad", button, [phase, fallback]);
      }, () => !stopped && shell.isConnected && (!experimental || !!controllerView?.ready()));
    }
  } catch {
    fallback("mount");
    throw new Error("product mount failed");
  }

  return { release, invalidate, handoff, appearance, syncBackdrop, setEditing };
}
