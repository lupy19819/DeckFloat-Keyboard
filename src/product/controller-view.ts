import { direction, transition, candidateIndex, bankStep } from "./controller-core.ts";
import type { State } from "./controller-core.ts";
import type { Context, keypad } from "./t9.ts";
import { emptyContext } from "./t9.ts";
const labels=["1 分词","2 ABC","3 DEF","4 GHI","5 JKL","6 MNO","7 PQRS","8 TUV","9 WXYZ"];
export function mountController(doc:Document,signal:AbortSignal,choose:Parameters<typeof keypad>[1],active:()=>boolean,touch:()=>void,dismiss?:()=>boolean){
  const win=doc.defaultView!;
  const element=doc.createElement("div");
  Object.assign(element.style,{display:"flex",flexDirection:"column",flex:"1",minHeight:"0",gap:"5px"});
  const preedit=doc.createElement("div"); preedit.setAttribute("aria-live","polite");
  Object.assign(preedit.style,{fontSize:"13px",minHeight:"20px",overflow:"hidden",whiteSpace:"nowrap",textOverflow:"ellipsis"});
  const grids=doc.createElement("div");
  Object.assign(grids.style,{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"6px",flex:"1",minHeight:"0"});
  function grid(){
    const g=doc.createElement("div");
    Object.assign(g.style,{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gridTemplateRows:"repeat(3,minmax(0,1fr))",gap:"2px"});
    const cells=Array.from({length:9},()=>{const c=doc.createElement("div");Object.assign(c.style,{display:"grid",placeItems:"center",minWidth:"0",overflow:"hidden",fontSize:"12px",borderRadius:"5px",textAlign:"center",background:"#414955",border:"1px solid transparent",overflowWrap:"anywhere"});g.append(c);return c;});
    grids.append(g);return cells;
  }
  const left=grid(),right=grid();
  const help=doc.createElement("div");help.textContent="LT 编码 · RT 选词 · LB 删除 · RB 空格 · A 回车 · B 清空/收起 · ↑↓ 翻页 · Y 粘贴";
  Object.assign(help.style,{fontSize:"11px",lineHeight:"1.35"});
  const status=doc.createElement("div");status.style.fontSize="11px";
  const fallback=doc.createElement("button");fallback.type="button";fallback.tabIndex=-1;fallback.textContent="返回触屏九键（X）";fallback.style.minHeight="28px";
  fallback.addEventListener("click",e=>{if(e.isTrusted&&!busy)touch();},{signal});
  element.append(preedit,grids,help,status,fallback);
  let context=emptyContext,busy=false,waiting=false,editing=false,feedback="",l=4,r=4;
  let machine:State={armed:false,buttons:[],action:null};
  let selected:number|undefined,raf=0,signature="",bank=0,tailPage:number|undefined;
  const index=()=>candidateIndex(bank,r,context.candidates.length);
  function render(){
    const next=JSON.stringify([context.preedit,context.candidates,context.page,bank,l,r,feedback,waiting,busy,editing]);
    if(signature===next)return;signature=next;
    preedit.textContent=(feedback||context.preedit||"手柄输入 · 中文")+(context.candidates.length&&!waiting?" · "+(context.page+1)+"页 "+(bank+1)+"/"+Math.ceil(context.candidates.length/9):"");
    for(let j=0;j<9;j++){
      left[j].textContent=labels[j];right[j].textContent=waiting?(j===4?"重试":""):(context.candidates[candidateIndex(bank,j,context.candidates.length)??-1]??"");
      left[j].style.borderColor=j===l?"#91c8e4":"transparent";right[j].style.borderColor=j===r?"#91c8e4":"transparent";
    }
    fallback.disabled=busy||!!context.preedit||waiting;
  }
  function reset(){machine={armed:false,buttons:[],action:null};l=r=4;selected=undefined;}
  win.addEventListener("blur",reset,{signal});doc.addEventListener("visibilitychange",reset,{signal});
  function tick(){
    if(signal.aborted)return;
    raf=win.requestAnimationFrame(tick);
    if(editing||doc.hidden||!doc.hasFocus()||!active()){reset();status.textContent="等待输入会话";render();return;}
    let pads:Gamepad[]=[];
    try{pads=Array.from(win.navigator.getGamepads?.()??[]).filter((g):g is Gamepad=>!!g&&g.connected&&g.mapping==="standard"&&g.axes.length>=4&&g.buttons.length>=16);}catch{/* CEF may deny Gamepad API */}
    if(pads.length!==1){reset();status.textContent=pads.length?"检测到多个手柄，请使用触屏九键":"未检测到标准手柄，请按键唤醒或返回触屏九键";render();return;}
    const pad=pads[0];
    if(selected!==pad.index){reset();selected=pad.index;}
    l=direction(pad.axes[0],pad.axes[1],l);r=direction(pad.axes[2],pad.axes[3],r);
    const buttons=Array.from(pad.buttons,b=>b.pressed||b.value>=0.65);
    // Consume busy-frame presses without replay; preserve direction for rapid repeated codes.
    machine=transition(machine,{left:l,right:r,buttons},true,busy);
    status.textContent=busy?"正在更新候选":machine.armed?"手柄已就绪":"请松开按键并让摇杆回中";
    const action=machine.action;
    if(action==="digit"&&!waiting)choose(["",String(l+1),true]);
    else if(action==="candidate"&&waiting&&r===4)choose(["","retry",true]);
    else if(action==="candidate"&&!waiting&&index()!==undefined)choose(["","select "+index(),true]);
    else if(action==="back")choose(["","back",true]);
    else if(action==="space")choose(["","space",true]);
    else if(action==="enter")choose(["","enter",true]);
    else if(action==="paste"&&!context.preedit&&!waiting)choose(["","paste",true]);
    else if((action==="prev"||action==="next")&&!waiting){
      const next=bankStep(bank,context.candidates.length,context.page,context.lastPage,action==="prev"?-1:1);
      if(next.command){tailPage=next.tail?context.page-1:undefined;choose(["",next.command,true]);}
      else bank=next.bank;
    }
    else if(action==="cancel"){if(context.preedit||waiting)choose(["","clear",true]);else dismiss?.();}
    else if(action==="touch"&&!context.preedit&&!waiting)touch();
    render();
  }
  signal.addEventListener("abort",()=>{win.cancelAnimationFrame(raf);reset();},{once:true});
  render();raf=win.requestAnimationFrame(tick);
  return {element,update(c:Context,p:boolean,n:string,w:boolean){
    if(c!==context){
      const changed=c.preedit!==context.preedit||c.page!==context.page||JSON.stringify(c.candidates)!==JSON.stringify(context.candidates);
      if(changed)bank=tailPage===c.page?Math.max(0,Math.ceil(c.candidates.length/9)-1):0;
      if(!p||changed)tailPage=undefined;
      context=c;
    }
    if(!p)tailPage=undefined;
    busy=p;feedback=n;waiting=w;render();
  },setEditing(v:boolean){editing=v;reset();render();}};
}
