import { rectNumbers } from "../../diagnostics/log.ts";
import type { SteamHost, Owner } from "./contract.ts";

export type ClassLookup = (fields: string[]) => Record<string, string> | undefined;
const containers=["VirtualKeyboardContainer","VirtualKeyboardStandaloneContainer","ModalVirtualKeyboardContainer"];
const attributes=["data-deckfloat-positioner","data-deckfloat-glass","data-deckfloat-keyboard-surface"] as const;
type Marker=typeof attributes[number];

// Resolve each field independently. Steam builds do not necessarily export
// the standalone, modal and inline names in the same webpack module.
function names(lookup:ClassLookup|undefined,field:string) {
  try {
    // Resolve the precise keyboard module before searching a generic field.
    const fields=field==="BackgroundGlass"?["BackgroundGlass","Blur"]:["VirtualKeyboardContainer","VirtualKeyboardStandaloneContainer"];
    const map=lookup?.(fields);
    return (map?.[field]??(field==="Positioner"?lookup?.(["Positioner","VirtualKeyboardContainer"]):lookup?.([field]))?.[field]??"").split(/\s+/).filter(Boolean);
  } catch { return []; }
}
function hasClass(el:Element,known:string[],field:string,keyboard=false) {
  if(known.some(name=>el.classList.contains(name))) return true;
  // Steam's CSS modules retain the semantic name between underscores.
  // Only accept keyboard-related module prefixes for keyboard surfaces.
  return Array.from(el.classList).some(name=>{
    const marker="_"+field+"_";
    const i=name.indexOf(marker);
    return i>0 && name.length>i+marker.length && (!keyboard||/keyboard/i.test(name.slice(0,i)));
  });
}

export function peelInPageBackdrop(root: HTMLElement, lookup: ClassLookup | undefined) {
  const nav = root.closest<HTMLElement>('[id="virtual keyboard"]');
  const doc=root.ownerDocument,win=doc.defaultView;
  if(!nav||!win) return;
  const posNames=names(lookup,"Positioner"),glassNames=names(lookup,"BackgroundGlass");
  const surfaceNames=containers.map(field=>({field,names:names(lookup,field)}));
  const isPositioner=(el:Element)=>hasClass(el,posNames,"Positioner",true);
  const isSurface=(el:Element)=>surfaceNames.some(x=>hasClass(el,x.names,x.field,true));
  const isGlass=(el:Element)=>hasClass(el,glassNames,"BackgroundGlass");
  const ancestors:HTMLElement[]=[];
  for(let el:HTMLElement|null=nav;el&&el!==doc.body&&el!==doc.documentElement&&ancestors.length<8;el=el.parentElement) ancestors.push(el);
  // Never clear generic dialogs, the application root, or a container that
  // also hosts another keyboard. Unknown backgrounds are intentionally left alone.
  const hosts=ancestors.filter(el=>(isPositioner(el)||isSurface(el)) &&
    !Array.from(el.querySelectorAll('[id="virtual keyboard"]')).some(other=>other!==nav));
  if(!hosts.length || hosts.some(el=>attributes.some(a=>el.hasAttribute(a)))) return;
  const outer=hosts[hosts.length-1];
  const positioner=hosts.find(isPositioner)??outer;
  const before=rectNumbers(positioner);
  const style=doc.createElement("style");
  style.textContent=`
    [data-deckfloat-positioner] { position:absolute!important; inset:auto 0 0!important; }
    [data-deckfloat-keyboard-surface], [data-deckfloat-positioner] {
      background:transparent!important; backdrop-filter:none!important; -webkit-backdrop-filter:none!important; box-shadow:none!important;
    }
    [data-deckfloat-keyboard-surface]::before, [data-deckfloat-keyboard-surface]::after,
    [data-deckfloat-positioner]::before, [data-deckfloat-positioner]::after {
      background:transparent!important; backdrop-filter:none!important; -webkit-backdrop-filter:none!important; box-shadow:none!important;
    }
    [data-deckfloat-glass] { opacity:0!important; pointer-events:none!important; backdrop-filter:none!important; -webkit-backdrop-filter:none!important; }
  `;
  const owned=new Map<Element,Set<Marker>>();
  let observer:MutationObserver|undefined;
  function mark(el:Element,a:Marker) {
    if(el.hasAttribute(a)) return;
    el.setAttribute(a,"");
    const set=owned.get(el)??new Set<Marker>();set.add(a);owned.set(el,set);
  }
  function stop() {
    observer?.disconnect();
    style.remove();
    for(const [el,set] of owned) for(const a of set) el.removeAttribute(a);
    owned.clear();
  }
  function scan() {
    // Drop references to replaced React nodes; do not retain detached trees.
    for(const [el,set] of owned) if(!el.isConnected) { for(const a of set)el.removeAttribute(a);owned.delete(el); }
    if(!root.isConnected||!outer.contains(root)) return;
    for(const host of hosts) {
      if(!host.isConnected||!host.contains(root))continue;
      mark(host,"data-deckfloat-keyboard-surface");
      if(isPositioner(host))mark(host,"data-deckfloat-positioner");
      // Walk only keyboard-owned branches. Never walk into the grid or custom
      // keyboard, and never hide a background wrapper containing interactive UI.
      function walk(parent:Element,depth:number) {
        if(depth>5)return;
        for(const child of Array.from(parent.children)) {
          if(child===root||child.classList.contains("df-t9")||child.classList.contains("df-native-edge"))continue;
          if(isGlass(child)&&!child.contains(root)&&!child.querySelector('input,textarea,button,a,[role="button"],[role="grid"],[contenteditable="true"]')) {
            mark(child,"data-deckfloat-glass");continue;
          }
          walk(child,depth+1);
        }
      }
      walk(host,0);
    }
  }
  try {
    doc.head.append(style);
    scan();
    if(hosts.some(el=>isPositioner(el)&&win.getComputedStyle(el).position!=="absolute")||
       [...owned].some(([el,set])=>set.has("data-deckfloat-glass")&&win.getComputedStyle(el).opacity!=="0")) {
      stop();return;
    }
    const Observer=(win as Window & {MutationObserver:typeof MutationObserver}).MutationObserver;
    observer=new Observer(records=>{
      // Candidate updates and native key state changes must not trigger a
      // full background scan on every keystroke.
      if(records.some(record=>{
        const target=record.target;
        if(target===root||root.contains(target))return false;
        const el=target.nodeType===1?target as Element:target.parentElement;
        return !el?.closest('.df-t9,.df-native-edge');
      }))scan();
    });
    observer.observe(outer,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});
  } catch { stop();return; }
  return {before,positioner,stop,glassCount:()=>[...owned].filter(([,set])=>set.has("data-deckfloat-glass")).length};
}


// Keyboard Opacity demonstrates that the native Positioner must leave normal
// flow in every Steam UI window, including a placeholder that does not contain
// our active keyboard grid. Apply only exact keyboard module class selectors,
// not generic layout or dialog selectors. Keep this style session-owned.
// The host QAM placeholder is a separate layout constraint from the keyboard
// Positioner. Reference: rnikoopour/steam-deck-full-size-menus,
// Full-Screen-Menus/bigpicture.css (v1.5.4). Preserve width and transform.
export function qamSelectors(lookup:ClassLookup|undefined) {
  const safe=(x:string)=>/^[A-Za-z0-9_-]+$/.test(x);
  const map=lookup?.(["ViewPlaceholder","Expanded","TabGroupPanel","Title"])??lookup?.(["ViewPlaceholder","FullHeight","Expanded"]);
  const selectors=['[class*="quickaccessmenu_ViewPlaceholder_"]','._2orc8-PBheKd3BvuGXV6ZL'];
  if(map?.ViewPlaceholder&&safe(map.ViewPlaceholder))selectors.unshift("."+map.ViewPlaceholder);
  const full=['[class*="quickaccessmenu_FullHeight_"]','._3ud27mXUQy5QSuYeKNy5LF'];
  if(map?.FullHeight&&safe(map.FullHeight))full.unshift("."+map.FullHeight);
  return {selectors,full};
}
export function mountWindowOverlay(host:SteamHost,owner:Owner,doc:Document,lookup:ClassLookup|undefined) {
  const styles=new Map<Document,HTMLStyleElement>();
  let stopped=false,lastResolve=-Infinity,css="";
  const safeClass=(x:string)=>/^[A-Za-z0-9_-]+$/.test(x);
  function resolve() {
    const now=host.performance.now();
    if(now-lastResolve<1000)return;
    lastResolve=now;
    const pos=names(lookup,"Positioner").filter(safeClass).map(x=>"."+x);
    // Explicit module-name fallbacks only; no generic Positioner selector.
    pos.push('[class*="virtualkeyboard_Positioner_"]','[class*="virtualkeyboardmanager_Positioner_"]');
    const glass=names(lookup,"BackgroundGlass").filter(safeClass).map(x=>"."+x);
    glass.push('[class*="_BackgroundGlass_"]');
    const direct=pos.flatMap(a=>glass.map(b=>a+" > "+b));
    css=pos.join(",")+" { position:absolute!important; left:0!important; right:0!important; bottom:0!important; top:auto!important; z-index:6000; }\n"+
        direct.join(",")+" { opacity:0!important; pointer-events:none!important; }";
    const qam=qamSelectors(lookup);
    css+="\n"+qam.selectors.map(x=>x+qam.full.map(y=>":not("+y+")").join("")).join(",")+" { height:calc(100vh - var(--basicui-header-height, 0px))!important; }";
  }
  function sync() {
    if(stopped)return;
    resolve();
    const docs=new Set<Document>([doc,host.document]);
    const store=host.SteamUIStore?.WindowStore;
    for(const instance of [owner,host.SteamUIStore?.ActiveWindowInstance,store?.GamepadUIMainWindowInstance,...(store?.SteamUIWindows??[])]) {
      try {const d=(instance?.BrowserWindow??instance?.m_BrowserWindow)?.document;if(d?.head)docs.add(d);} catch {/* closed CEF window */}
    }
    for(const [d,style] of styles)if(!docs.has(d)||!style.isConnected){style.remove();styles.delete(d);}
    for(const d of docs) {
      try {
        if(!d.head)continue;
        let style=styles.get(d);
        if(!style){style=d.createElement("style");style.setAttribute("data-df-window-overlay","");styles.set(d,style);style.textContent=css;d.head.append(style);}
        else if(style.textContent!==css)style.textContent=css;
      } catch {/* inaccessible CEF window */}
    }
  }
  function stop(){stopped=true;for(const style of styles.values())style.remove();styles.clear();}
  sync();
  return {sync,stop};
}
