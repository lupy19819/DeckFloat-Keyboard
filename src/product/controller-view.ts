import { direction, transition, candidateIndex, bankStep, inputModes, literalGroups } from "./controller-core.ts";
import type { State, DirectMode } from "./controller-core.ts";
import type { Context, keypad } from "./t9.ts";
import { emptyContext, symbolPages } from "./t9.ts";
import { spellingOptions } from "./spelling.ts";
import { bindDismissTap } from "./interaction.ts";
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
  bindDismissTap(fallback,signal,()=>!fallback.disabled,touch);
  element.append(preedit,grids,help,status,fallback);
  let context=emptyContext,busy=false,pending=0,waiting=false,editing=false,feedback="",l=4,r=4;
  let mode:DirectMode="中文",upper=false,symbolPage=1,group=4,spelling=false,spellBank=0,digitBurst=false,hint="";
  let spellCacheKey="",spellCache:ReturnType<typeof spellingOptions>=[];
  const spellChoices=()=>{const key=context.preedit+"|"+!!context.canUndoSpell;if(key!==spellCacheKey){spellCacheKey=key;spellCache=spellingOptions(context.preedit);if(context.canUndoSpell)spellCache.unshift({label:"↶ 撤销",command:"unspell",expanded:false});}return spellCache;};
  const groups=()=>literalGroups(mode,upper,symbolPages[symbolPage]);
  const directChars=()=>Array.from(groups()[group]??"");
  let machine:State={armed:false,buttons:[],action:null};
  let selected:number|undefined,raf=0,signature="",bank=0,tailPage:number|undefined;
  const index=()=>candidateIndex(bank,r,context.candidates.length);
  function render(){
    const next=JSON.stringify([context.preedit,context.candidates,context.canUndoSpell,context.page,bank,l,r,feedback,waiting,busy,editing,mode,upper,symbolPage,group,spelling,spellBank]);
    if(signature===next)return;signature=next;
    const words=spelling?spellChoices().map(v=>v.label):mode==="中文"?context.candidates:directChars();
    const offset=spelling?spellBank:mode==="中文"?bank:0;
    const groupLabels=groups();
    preedit.textContent=(feedback||context.preedit||("手柄输入 · "+mode+(mode==="英文"?(upper?" 大写":" 小写"):mode==="符号"?" "+(symbolPage+1)+"/"+symbolPages.length:"")))+(spelling?" · 拼音 "+(offset+1)+"/"+Math.max(1,Math.ceil(words.length/9)):mode==="中文"&&words.length&&!waiting?" · "+(context.page+1)+"页 "+(bank+1)+"/"+Math.ceil(words.length/9):"");
    help.textContent=mode==="中文"?"LT 编码 · RT 选词 · ← 拼音 · → 模式 · ↑↓ 翻页 · LB 删除 · RB 空格 · A 回车 · B 清空/收起 · Y 粘贴": "LT 选组 · RT 输入 · → 模式 · "+(mode==="英文"?"← 大小写 · ":mode==="符号"?"↑↓ 符号页 · ":"")+"LB 删除 · RB 空格 · A 回车 · B 收起 · Y 粘贴";
    for(let j=0;j<9;j++){
      left[j].textContent=mode==="中文"?labels[j]:groupLabels[j]||"—";right[j].textContent=waiting?(j===4?"重试":""):(words[candidateIndex(offset,j,words.length)??-1]??"");
      left[j].style.background=mode!=="中文"&&group===j?"#386c72":"#414955";
      left[j].style.borderColor=j===l?"#91c8e4":"transparent";right[j].style.borderColor=j===r?"#91c8e4":"transparent";
    }
    fallback.disabled=busy||!!context.preedit||waiting;
  }
  function setStatus(value:string){if(status.textContent!==value)status.textContent=value;}
  function reset(){machine={armed:false,buttons:[],action:null};l=r=4;selected=undefined;digitBurst=false;hint="";}
  win.addEventListener("blur",reset,{signal});doc.addEventListener("visibilitychange",reset,{signal});
  function tick(){
    if(signal.aborted)return;
    raf=win.requestAnimationFrame(tick);
    if(editing||doc.hidden||!doc.hasFocus()||!active()){reset();setStatus("等待输入会话");render();return;}
    let pads:Gamepad[]=[];
    try{pads=Array.from(win.navigator.getGamepads?.()??[]).filter((g):g is Gamepad=>!!g&&g.connected&&g.mapping==="standard"&&g.axes.length>=4&&g.buttons.length>=16);}catch{/* CEF may deny Gamepad API */}
    if(pads.length!==1){reset();setStatus(pads.length?"检测到多个手柄，请使用触屏九键":"未检测到标准手柄，请按键唤醒或返回触屏九键");render();return;}
    const pad=pads[0];
    if(selected!==pad.index){reset();selected=pad.index;}
    l=direction(pad.axes[0],pad.axes[1],l);r=direction(pad.axes[2],pad.axes[3],r);
    const buttons=Array.from(pad.buttons,b=>b.pressed||b.value>=0.65);
    // Only independent code strokes can join a running code burst. Never queue an index into a stale menu.
    machine=transition(machine,{left:l,right:r,buttons},true,busy,digitBurst&&mode==="中文"&&!waiting);
    const action=machine.action;
    if(action)hint="";
    if(action==="digit"&&!waiting){
      if(mode==="中文"){
        if(pending>=24)hint="输入队列已满，请稍等";
        else {spelling=false;spellBank=0;digitBurst=true;choose(["",String(l+1),true]);}
      }else if(groups()[l])group=l;
    }
    else if(action==="candidate"&&waiting&&r===4)choose(["","retry",true]);
    else if(action==="candidate"&&!waiting){
      if(spelling){const choices=spellChoices();const option=choices[candidateIndex(spellBank,r,choices.length)??-1];if(option){spelling=false;spellBank=0;bank=0;choose(["",option.command,true]);}}
      else if(mode==="中文"){const i=index();if(i!==undefined)choose(["","select "+i,true]);}
      else {const chars=directChars();const char=chars[candidateIndex(0,r,chars.length)??-1];if(char)choose([char,char,false]);}
    }
    else if(action==="mode"){
      if(context.preedit||waiting)hint="请先选词或清空";
      else {mode=inputModes[(inputModes.indexOf(mode)+1)%inputModes.length];group=4;spelling=false;spellBank=0;}
    }
    else if(action==="spell"){
      if(mode==="英文")upper=!upper;
      else if(mode==="中文"&&context.preedit&&!waiting){if(spellChoices().length){spelling=!spelling;spellBank=0;}else hint="当前拼音无需消歧";}
    }
    else if(action==="back")choose(["","back",true]);
    else if(action==="space")choose(["","space",true]);
    else if(action==="enter")choose(["","enter",true]);
    else if(action==="paste"&&!context.preedit&&!waiting)choose(["","paste",true]);
    else if((action==="prev"||action==="next")&&!waiting){
      const delta=action==="prev"?-1:1;
      if(spelling)spellBank=Math.max(0,Math.min(Math.ceil(spellChoices().length/9)-1,spellBank+delta));
      else if(mode==="符号"){symbolPage=(symbolPage+delta+symbolPages.length)%symbolPages.length;group=4;}
      else if(mode==="中文"){
        const next=bankStep(bank,context.candidates.length,context.page,context.lastPage,delta);
        if(next.command){tailPage=next.tail?context.page-1:undefined;choose(["",next.command,true]);}
        else bank=next.bank;
      }
    }
    else if(action==="cancel"){if(spelling){spelling=false;spellBank=0;}else if(context.preedit||waiting)choose(["","clear",true]);else dismiss?.();}
    else if(action==="touch"&&!context.preedit&&!waiting)touch();
    setStatus(hint||(busy?"正在更新候选 · "+pending+" 待处理":machine.armed?"手柄已就绪":"请松开按键并让摇杆回中"));
    render();
  }
  signal.addEventListener("abort",()=>{win.cancelAnimationFrame(raf);reset();},{once:true});
  render();raf=win.requestAnimationFrame(tick);
  return {element,update(c:Context,p:number,n:string,w:boolean){
    if(c!==context){
      const changed=c.preedit!==context.preedit||c.page!==context.page||JSON.stringify(c.candidates)!==JSON.stringify(context.candidates);
      if(changed){bank=tailPage===c.page?Math.max(0,Math.ceil(c.candidates.length/9)-1):0;spellBank=0;if(!c.preedit)spelling=false;}
      if(!p||changed)tailPage=undefined;
      context=c;
    }
    if(!p)tailPage=undefined;
    pending=p;busy=p>0;if(!busy)digitBurst=false;feedback=n;waiting=w;render();
  },setEditing(v:boolean){editing=v;reset();render();}};
}
