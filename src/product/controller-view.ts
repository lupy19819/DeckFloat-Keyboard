import { controllerSource } from "./controller-source.ts";
import {linuxPadSource} from "./linux-pad.ts";
import type {LinuxPadRpc} from "./linux-pad.ts";
import type { PadFrame, SteamInputSource } from "./controller-source.ts";
import { translator } from "./i18n.ts";
import type { Locale } from "./i18n.ts";
import { direction, transition, candidateIndex, bankStep, modeAfter, modeHoldMs, exactSlots } from "./controller-core.ts";
import type { State } from "./controller-core.ts";
import type { Context, keypad } from "./t9.ts";
import { emptyContext, symbolPages } from "./t9.ts";
import { spellingOptions } from "./spelling.ts";
import { bindDismissTap } from "./interaction.ts";
import { englishGroups,predictEnglish } from "./english-predict.ts";

const labels=["1 分词","2 ABC","3 DEF","4 GHI","5 JKL","6 MNO","7 PQRS","8 TUV","9 WXYZ"];
type Language="中文"|"英文";
type Entry={label:string;kind:"literal"|"command"|"letter"|"word";value:string};
type Menu={kind:string;cells:(Entry|undefined)[];key:string};
let lastLanguage:Language="中文";
function literal(value:string):Entry|undefined{return value?{label:value,kind:"literal",value}:undefined;}
const cnIdle=["@","？","！","，","。","/","#","：","\\"];
const enIdle=["@","k","?","j",".","l",",","/","!"];
const numberIdle=["+","%","-","/","0",".","(",":",")"];
const idleCache=new Map<string,string[][]>();
function idlePages(language:Language,numeric:boolean){
  const key=numeric?"numeric":language;
  const cached=idleCache.get(key);if(cached)return cached;
  const first=numeric?numberIdle:language==="英文"?enIdle:cnIdle;
  const reserve=new Set(first);const rest=Array.from(new Set(Array.from(symbolPages.join("")))).filter(x=>!reserve.has(x));
  const size=numeric?8:9;const pages=[first];
  for(let i=0;i<rest.length;i+=size){
    const page=rest.slice(i,i+size);while(page.length<size)page.push("");
    if(numeric)page.splice(4,0,"0");pages.push(page);
  }
  idleCache.set(key,pages);return pages;
}
function menu(kind:string,cells:(Entry|undefined)[]):Menu{return {kind,cells,key:JSON.stringify([kind,cells])};}
function indexed(kind:string,words:string[],offset:number,entry:(w:string,i:number)=>Entry):Menu{
  return menu(kind,Array.from({length:9},(_,j)=>{const i=candidateIndex(offset,j,words.length);return i===undefined?undefined:entry(words[i],i);}));
}
export function mountController(doc:Document,signal:AbortSignal,choose:Parameters<typeof keypad>[1],active:()=>boolean,touch:()=>void,dismiss?:()=>boolean,locale?:Locale,steamInput?:SteamInputSource,linuxRpc?:LinuxPadRpc,onUnavailable?:(detail:string)=>void){
  const tr=translator(locale),englishProfile=locale==="en";
  const win=doc.defaultView!;
  const source=controllerSource(win,signal,steamInput);
  const linux=linuxPadSource(win,signal,linuxRpc);
  let inputReady=false,linuxOwner=false,missingSince:number|undefined;
  const element=doc.createElement("div");element.dataset.dfController="true";
  Object.assign(element.style,{display:"flex",flexDirection:"column",flex:"1",minHeight:"0",gap:"5px"});
  const preedit=doc.createElement("div");preedit.setAttribute("aria-live","polite");
  Object.assign(preedit.style,{fontSize:"13px",minHeight:"20px",overflow:"hidden",whiteSpace:"nowrap",textOverflow:"ellipsis"});
  const grids=doc.createElement("div");
  Object.assign(grids.style,{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"6px",flex:"1",minHeight:"0"});
  function grid(side:string){
    const g=doc.createElement("div");g.dataset.controllerSide=side;
    Object.assign(g.style,{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gridTemplateRows:"repeat(3,minmax(0,1fr))",gap:"2px"});
    const cells=Array.from({length:9},()=>{const c=doc.createElement("div");Object.assign(c.style,{display:"grid",placeItems:"center",minWidth:"0",overflow:"hidden",fontSize:"12px",borderRadius:"5px",textAlign:"center",background:"#414955",border:"1px solid transparent",overflowWrap:"anywhere"});g.append(c);return c;});
    grids.append(g);return cells;
  }
  const left=grid("left"),right=grid("right");
  const help=doc.createElement("div");Object.assign(help.style,{fontSize:"11px",lineHeight:"1.35"});
  const status=doc.createElement("div");status.style.fontSize="11px";
  const fallback=doc.createElement("button");fallback.type="button";fallback.tabIndex=-1;fallback.textContent=tr("返回触屏九键（X）");fallback.style.minHeight="28px";
  bindDismissTap(fallback,signal,()=>!fallback.disabled,touch);
  element.append(preedit,grids,help,status,fallback);
  let context=emptyContext,busy=false,pending=0,waiting=false,editing=false,feedback="",l=4,r=4;
  let language:Language=englishProfile?"英文":lastLanguage,exactOnly=false,numeric=false,upper=false,symbolPage=0,spelling=false,spellBank=0,bank=0,tailPage:number|undefined;
  let seq="",englishBank=0,englishCache="",englishMatches:string[]=[],suppressLeft:number|undefined,centerExact=false;
  let digitBurst=false,directBurst=false,hint="",modeStart:number|undefined,locked:Menu|undefined,blockedRight=false;
  let spellCacheKey="",spellCache:ReturnType<typeof spellingOptions>=[];
  const spellChoices=()=>{const key=context.preedit+"|"+!!context.canUndoSpell;if(key!==spellCacheKey){spellCacheKey=key;spellCache=spellingOptions(context.preedit);if(context.canUndoSpell)spellCache.unshift({label:"↶ 撤销",command:"unspell",expanded:false});}return spellCache;};
  const predictions=()=>{if(seq!==englishCache){englishCache=seq;englishMatches=predictEnglish(seq);}return englishMatches;};
  const cased=(s:string)=>upper?s.toUpperCase():s;
  const composing=()=>!!context.preedit||!!seq||waiting;
  const pages=()=>idlePages(language,numeric);
  function currentMenu():Menu{
    if(waiting)return menu("待确认",Array.from({length:9},(_,i)=>i===4?{label:"重试",kind:"command",value:"retry"}:undefined));
    if(spelling){const opts=spellChoices();return indexed("拼音",opts.map(x=>x.label),spellBank,(w,i)=>({label:w,kind:"command",value:opts[i].command}));}
    if(numeric)return menu("数字符号",pages()[symbolPage].map(literal));
    if(language==="英文"){
      const group=englishGroups[l];
      if((l!==4&&suppressLeft!==l&&group)||centerExact){
        return menu("精确字母",exactSlots(cased(centerExact?"jkl":group)).map(x=>x?{label:x,kind:"letter",value:x}:undefined));
      }
      if(seq)return indexed("英文候选",predictions(),englishBank,w=>({label:cased(w),kind:"word",value:cased(w)}));
      return menu("字母与符号",pages()[symbolPage].map((x,i)=>symbolPage===0&&[1,3,5].includes(i)?{label:cased(x),kind:"letter",value:cased(x)}:literal(x)));
    }
    if(busy&&digitBurst&&!context.preedit)return menu("正在计算候选",Array(9).fill(undefined));
    if(context.preedit)return indexed("中文候选",context.candidates,bank,(w,i)=>({label:w,kind:"command",value:"select "+i}));
    return menu("常用符号",pages()[symbolPage].map(literal));
  }
  let machine:State={armed:false,buttons:[],action:null},selected:string|undefined,raf=0,signature="",inputEpoch=0;
  function render(){
    const visible=locked??currentMenu();
    const next=JSON.stringify([visible.key,context.preedit,context.page,l,r,feedback,waiting,busy,editing,language,numeric,upper,seq,symbolPage,blockedRight,exactOnly]);
    if(signature===next)return;signature=next;
    const mode=numeric?"数字":language;
    preedit.textContent=(feedback||context.preedit||seq||tr("手柄输入 · ")+tr(mode))+(language==="英文"&&!numeric?tr(upper?" · 大写":" · 小写"):"")+" · "+tr(visible.kind)+(exactOnly&&!numeric?" · ABC":"");
    if(seq&&!predictions().length&&!locked)preedit.textContent+=tr(" · 无匹配，LB 修正");
    help.textContent=englishProfile?"LT code/number · RT select · → tap T9/ABC, hold numbers · ↑↓ pages · ← case · LB delete · RB space · A Enter · B cancel · Y paste · L3 JKL":"LT "+(numeric?"数字":"编码")+" · RT "+(numeric?"0/符号":"确认")+" · →短按中英 / 长按数字 · ↑↓翻页 · ←"+(language==="中文"?"拼音":"大小写")+" · LB删除 · RB空格 · A回车 · B取消 · Y粘贴";
    for(let j=0;j<9;j++){
      left[j].textContent=numeric?String(j+1):language==="中文"?labels[j]:j===0?"1":englishGroups[j].toUpperCase();
      right[j].textContent=visible.cells[j]?.kind==="command"&&visible.cells[j]?.value==="retry"?tr("重试"):visible.cells[j]?.label??"";
      left[j].style.borderColor=j===l?"#91c8e4":"transparent";
      right[j].style.borderColor=j===r&&!blockedRight?"#91c8e4":"transparent";
    }
    fallback.disabled=busy||composing();
  }
  function setStatus(value:string){value=tr(value);if(status.textContent!==value)status.textContent=value;}
  function unlock(){locked=undefined;blockedRight=r!==4;}
  function resetPhysical(){machine={armed:false,buttons:[],action:null};l=r=4;selected=undefined;digitBurst=directBurst=false;hint="";modeStart=undefined;locked=undefined;blockedRight=false;suppressLeft=undefined;centerExact=false;}
  function resetLocal(){seq="";englishBank=0;symbolPage=0;spelling=false;spellBank=0;bank=0;tailPage=undefined;suspend();render();}
  function changeMode(elapsed:number){
    if(composing()||busy){hint="请先选词或清空";return;}
    const next=modeAfter(language,numeric,elapsed);
    if(englishProfile&&!numeric&&elapsed<modeHoldMs){exactOnly=!exactOnly;}else numeric=next.numeric;
    if(!englishProfile){language=next.language;lastLanguage=language;}symbolPage=0;englishBank=0;spelling=false;centerExact=false;suppressLeft=l;unlock();
  }
  function queueLiteral(value:string){if(pending>=24){hint="输入队列已满";return false;}directBurst=true;choose([value,value,false]);return true;}
  function select(entry:Entry){
    if(entry.kind==="command"){directBurst=false;spelling=false;spellBank=0;choose(["",entry.value,true]);}
    else if(entry.kind==="word"){if(queueLiteral(entry.value)){seq="";englishBank=0;symbolPage=0;suppressLeft=l;}}
    else if(entry.kind==="letter"&&seq){if(seq.length<48){seq+=entry.value.toLowerCase();englishBank=0;}else hint="编码已达上限";}
    else if(entry.kind==="letter"||entry.kind==="literal")queueLiteral(entry.value);
    centerExact=false;
  }
  const suspend=()=>{inputEpoch++;source.reset();linux.active(false);inputReady=false;linuxOwner=false;missingSince=undefined;resetPhysical();};
  win.addEventListener("blur",suspend,{signal});doc.addEventListener("visibilitychange",suspend,{signal});
  function tick(){
    if(signal.aborted)return;raf=win.requestAnimationFrame(tick);
    if(editing||doc.hidden||!doc.hasFocus()||!active()){suspend();setStatus("等待输入会话");render();return;}
    linux.active(true);
    const raw=linux.take();
    if(raw.ready!==linuxOwner||raw.ready&&raw.reset){resetPhysical();source.reset();linuxOwner=raw.ready;}
    if(raw.ready)source.reset();
    const sample=raw.ready?{frames:raw.frames,status:"linux"}:source.poll();
    if(raw.ready&&!raw.frames.length)return;
    inputReady=sample.frames.length>0;
    if(!sample.frames.length){
      if(linuxRpc){missingSince??=win.performance.now();if(win.performance.now()-missingSince>=8000){onUnavailable?.(raw.counts.length===4?`E${raw.counts[0]} H${raw.counts[1]} R${raw.counts[2]} P${raw.counts[3]}`:raw.status);return;}}
      resetPhysical();
      setStatus(raw.status==="waiting"&&raw.counts.length===4?tr("请拨动摇杆，再松开回中")+` · E${raw.counts[0]} H${raw.counts[1]} R${raw.counts[2]} P${raw.counts[3]}`:sample.status==="waiting"?"等待 Steam 手柄状态，请松开按键":sample.status==="invalid"?"Steam 手柄状态异常，请松开按键":sample.status==="multiple"?"检测到多个手柄，请使用触屏九键":sample.status==="unmapped"?"检测到手柄，但浏览器未提供标准映射":sample.status==="registrationFailed"?"Steam 手柄订阅失败，正在重试":raw.status==="waiting"?"请拨动摇杆，再松开回中":raw.status==="permission"?"Linux 手柄读取权限不足":"Steam 原生接口不可用，浏览器未检测到手柄");
      render();return;
    }
    missingSince=undefined;
    // A recipient change can occur inside active() or processFrame(). Do not replay an old batch into the new field.
    const epoch=inputEpoch;
    for(const pad of sample.frames){if(signal.aborted||editing||doc.hidden||!doc.hasFocus()||!active()||epoch!==inputEpoch)break;processFrame(pad,sample.status);}
  }
  function processFrame(pad:PadFrame,sourceName:string){
    if(selected!==pad.id){resetPhysical();selected=pad.id;}
    if(!pad.axes.every(Number.isFinite)){resetPhysical();setStatus("摇杆数据异常");render();return;}
    const eventTime=pad.time??win.performance.now();
    const oldL=l,oldR=r;
    l=direction(pad.axes[0],pad.axes[1],l);r=direction(pad.axes[2],pad.axes[3],r);
    if(l!==oldL){suppressLeft=undefined;centerExact=false;}
    if(r===4){locked=undefined;blockedRight=false;}
    // A right-stick gesture captures the displayed semantic menu, not a mutable index.
    if(oldR===4&&r!==4&&!blockedRight)locked=currentMenu();
    const buttons=pad.buttons;
    const direct=numeric||(!composing()&&directBurst);
    machine=transition(machine,{left:l,right:r,buttons},true,busy,(digitBurst&&language==="中文"&&!numeric&&!waiting)||(direct&&numeric)||(directBurst&&language==="英文"&&!numeric&&!waiting),direct&&!blockedRight);
    const action=machine.action;
    if(action)hint="";
    if(modeStart!==undefined){
      if(busy||buttons.some((b,i)=>b&&i!==15))modeStart=undefined;
      else if(!buttons[15]){changeMode(Math.max(0,eventTime-modeStart));modeStart=undefined;}
    }
    if(action==="mode")modeStart=eventTime;
    else if(action==="digit"&&!waiting){
      // A numeric LT stroke does not change the right menu: preserve the other hand.
      if(!numeric){unlock();centerExact=false;symbolPage=0;}
      if(numeric)queueLiteral(String(l+1));
      else if(language==="英文"){if(exactOnly){hint="Use RT to select exact letters";suppressLeft=undefined;}else if(l!==0&&seq.length<48){seq+=String(l+1);englishBank=0;suppressLeft=l;}else if(l===0)hint="1 不参与英文编码";}
      else if(pending>=24)hint="输入队列已满";
      else {spelling=false;spellBank=0;digitBurst=true;choose(["",String(l+1),true]);}
    }
    else if(action==="candidate"&&!blockedRight){
      const visible=locked??currentMenu(),entry=visible.cells[r];
      if(entry){
        // Engine/word selections must not repeat from a frozen menu after commit.
        const stable=entry.kind==="literal"||entry.kind==="letter";
        select(entry);
        if(!stable||visible.key!==currentMenu().key)unlock();
      }
    }
    else if(action==="centerExact"&&language==="英文"&&!numeric&&!waiting){centerExact=!centerExact;suppressLeft=undefined;unlock();}
    else if(action==="spell"){
      unlock();
      if(language==="英文"&&!numeric)upper=!upper;
      else if(!numeric&&context.preedit&&!waiting){if(spellChoices().length){spelling=!spelling;spellBank=0;}else hint="当前拼音无需消歧";}
    }
    else if(action==="back"){unlock();if(seq){seq=seq.slice(0,-1);englishBank=0;}else choose(["","back",true]);}
    else if(action==="space"||action==="enter"){
      unlock();if(seq){const word=predictions()[0];if(word&&queueLiteral(cased(word))){seq="";englishBank=0;symbolPage=0;suppressLeft=l;}else if(!word)hint="无匹配，请先修正编码";}
      else choose(["",action==="space"?"space":"enter",true]);
    }
    else if(action==="paste"&&!composing())choose(["","paste",true]);
    else if((action==="prev"||action==="next")&&!waiting){
      unlock();const delta=action==="prev"?-1:1;
      if(spelling)spellBank=Math.max(0,Math.min(Math.ceil(spellChoices().length/9)-1,spellBank+delta));
      else if(seq)englishBank=Math.max(0,Math.min(Math.max(0,Math.ceil(predictions().length/9)-1),englishBank+delta));
      else if(context.preedit&&!numeric&&language==="中文"){
        const next=bankStep(bank,context.candidates.length,context.page,context.lastPage,delta);
        if(next.command){tailPage=next.tail?context.page-1:undefined;choose(["",next.command,true]);}else bank=next.bank;
      }else{symbolPage=(symbolPage+delta+pages().length)%pages().length;centerExact=false;suppressLeft=l;}
    }
    else if(action==="cancel"){
      unlock();if(centerExact){centerExact=false;}else if(spelling){spelling=false;spellBank=0;}else if(seq){seq="";englishBank=0;symbolPage=0;suppressLeft=l;}else if(context.preedit||waiting)choose(["","clear",true]);else if(numeric){numeric=false;symbolPage=0;}else dismiss?.();
    }
    else if(action==="touch"&&!composing())touch();
    setStatus(hint||(modeStart!==undefined&&eventTime-modeStart>=modeHoldMs?"松开进入/退出数字":busy?"正在更新 · "+pending+" 待处理":machine.armed?(sourceName==="steam"?"Steam 手柄已就绪":sourceName==="linux"?(pad.id.startsWith("hid")?"HID 手柄已就绪":pad.id.startsWith("snapshot:")?"Linux 状态手柄已就绪":"Linux 手柄已就绪"):"手柄已就绪"):"请松开按键并让摇杆回中"));
    render();
  }
  signal.addEventListener("abort",()=>{win.cancelAnimationFrame(raf);resetPhysical();},{once:true});
  render();raf=win.requestAnimationFrame(tick);
  return {element,resetLocal,ready:()=>inputReady&&machine.armed,update(c:Context,p:number,n:string,w:boolean){
    if(c!==context){
      const changed=c.preedit!==context.preedit||c.page!==context.page||JSON.stringify(c.candidates)!==JSON.stringify(context.candidates);
      if(changed){bank=tailPage===c.page?Math.max(0,Math.ceil(c.candidates.length/9)-1):0;spellBank=0;if(!c.preedit){spelling=false;symbolPage=0;}unlock();}
      if(!p||changed)tailPage=undefined;context=c;
    }
    if(!p)tailPage=undefined;
    if(waiting!==w)unlock();
    pending=p;busy=p>0;if(!busy)digitBurst=directBurst=false;feedback=n;waiting=w;render();
  },setEditing(v:boolean){if(editing!==v){editing=v;suspend();}render();}};
}
