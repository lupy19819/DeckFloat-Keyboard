import type { Owner, SteamHost } from "./contract.ts";
import type { Rect } from "../../product/avoidance.ts";
import type { ClassLookup } from "./presentation.ts";
type WindowStore = { SteamUIWindows?: Owner[]; GamepadUIMainWindowInstance?: Owner };
export function openMenu(host:SteamHost, owner:Owner):number|undefined {
  try {
    const store=host.SteamUIStore as (SteamHost["SteamUIStore"] & {m_WindowStore?:WindowStore})|undefined;
    const main=store?.WindowStore?.GamepadUIMainWindowInstance??store?.m_WindowStore?.GamepadUIMainWindowInstance;
    return main?.MenuStore?.GetOpenSideMenu?.()??main?.m_MenuStore?.m_eOpenSideMenu??(main?.MenuStore as {m_eOpenSideMenu?:number}|undefined)?.m_eOpenSideMenu??owner.MenuStore?.GetOpenSideMenu?.()??owner.m_MenuStore?.m_eOpenSideMenu;
  } catch { return undefined; }
}
const names:Record<number,string>={1:"MainMenu",2:"QuickAccess"};
function documents(host:SteamHost,owner:Owner,doc:Document) {
  const result=new Set([doc]);
  try { const main=host.SteamUIStore?.WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow?.document; if(main) result.add(main); } catch {}
  for(const instance of [owner,...(host.SteamUIStore?.WindowStore?.SteamUIWindows??[])]) {
    try { if(instance.BrowserWindow?.document) result.add(instance.BrowserWindow.document); } catch {/* closed view */}
  }
  return result;
}
export function menuElements(doc:Document, menu:number):HTMLElement[] {
  const name=names[menu];
  if(!name) return [];
  const selectors=menu===2?'#QuickAccess-Menu':'#MainMenu-Menu';
  return Array.from(doc.querySelectorAll<HTMLElement>(selectors));
}
export function measureSidebars(host:SteamHost,owner:Owner,doc:Document,lookup?:ClassLookup):Rect[] {
  const menu=openMenu(host,owner);
  if(menu!==1&&menu!==2) return [];
  const w=doc.documentElement.clientWidth,h=doc.documentElement.clientHeight;
  const result:Rect[]=[];
  for(const other of documents(host,owner,doc)) {
    try {
      const win=other.defaultView;
      if(!win) continue;
      // A separate full-screen CEF view shares the viewport coordinates only
      // when its logical dimensions match. Never guess from a stale popup.
      if(other!==doc && (Math.abs(other.documentElement.clientWidth-w)>2||Math.abs(other.documentElement.clientHeight-h)>2)) continue;
      const elements=menuElements(other,menu);
      // The transformed host placeholder, not the popup viewport, exposes the visible QAM bounds.
      if(menu===2 && lookup) {
        const map=lookup(["ViewPlaceholder","Expanded","TabGroupPanel","Title"]);
        if(map?.ViewPlaceholder) {
          const found=Array.from(other.getElementsByClassName(map.ViewPlaceholder));
          if(found.length===1) elements.unshift(found[0] as HTMLElement);
        }
      }
      for(const el of elements) {
        const style=win.getComputedStyle(el),r=el.getBoundingClientRect();
        if(style.visibility!=="visible"||style.display==="none"||r.width<40||r.height<40) continue;
        const left=Math.max(0,r.left),top=Math.max(0,r.top),right=Math.min(w,r.right),bottom=Math.min(h,r.bottom);
        if(right<=left||bottom<=top||right-left>=w-2) continue;
        if(menu===2 ? w-right>12 : left>12) continue;
        result.push({left,top,width:right-left,height:bottom-top});
      }
    } catch {/* inaccessible view: no fabricated geometry */}
  }
  return result;
}
export function insideMenu(doc:Document,element:Element,menu:number) {
  return menuElements(doc,menu).some(el=>el.contains(element)) || (menu===2 && !!element.closest('[id^="quickaccess_content_"]'));
}
