import {controllerSource} from "./controller-source.ts";
import type {PadFrame,SteamInputSource} from "./controller-source.ts";
import {linuxPadSource} from "./linux-pad.ts";
import type {LinuxPadRpc} from "./linux-pad.ts";
import {translator} from "./i18n.ts";
import type {Locale} from "./i18n.ts";
import {direction} from "./controller-core.ts";
import {resolveSingleStickIntent,candidateMove,gridMove,canConfirmCandidate,alphabetMove} from "./single-stick-core.ts";
import type {Physical,Surface,NavDirection,CandidateTicket} from "./single-stick-core.ts";
import type {Context,keypad} from "./t9.ts";
import {emptyContext,symbolPages} from "./t9.ts";
import {spellingOptions} from "./spelling.ts";
import {bindDismissTap} from "./interaction.ts";
import {englishGroups,predictEnglish} from "./english-predict.ts";

type Language="中文"|"英文";
type Focus="word"|"spell"|"more";
type LiteralSurface="digits"|"symbols"|"alphabet"|"refine";
const letterOrder="qwertyuiopasdfghjklzxcvbnm";
const physical:Physical[]=["A","B","X","Y","LB","RB","LT","RT"];
const nav:Record<number,NavDirection>={12:"up",13:"down",14:"left",15:"right"};
const tabs:LiteralSurface[]=["digits","symbols","alphabet"];
let lastLanguage:Language="中文";

export function mountController(doc:Document,signal:AbortSignal,choose:Parameters<typeof keypad>[1],active:()=>boolean,touch:()=>void,dismiss?:()=>boolean,locale?:Locale,steamInput?:SteamInputSource,linuxRpc?:LinuxPadRpc,onUnavailable?:(detail:string)=>void){
  const tr=translator(locale),englishProfile=locale==="en",local=(zh:string,en:string)=>englishProfile?en:zh;
  const win=doc.defaultView!;
  const source=controllerSource(win,signal,steamInput),linux=linuxPadSource(win,signal,linuxRpc);
  let inputReady=false,linuxOwner=false,missingSince:number|undefined;
  let context=emptyContext,busy=false,pending=0,waiting=false,editing=false,feedback="",hint="";
  let language:Language=englishProfile?"英文":lastLanguage,upper=false,seq="",englishCache="",englishMatches:string[]=[];
  let surface:Surface="text",menuReturn:Surface="text",literalIndex=0,tabFocus=false,tabIndex=0;
  let wordIndex=0,spellIndex=0,focus:Focus="word",englishPage=0,pageMove:"head"|"tail"|undefined;
  let generation=0,inputEpoch=0,digitBurst=false,armed=false,buttons:boolean[]=[],selected:string|undefined,l=4,raf=0,signature="";
  let repeatKey=-1,repeatAt=0,repeatDomain="";
  let displayedTicket:CandidateTicket|undefined;
  let spellKey="",spellCache:ReturnType<typeof spellingOptions>=[];
  const spellChoices=()=>{const key=context.preedit+"|"+!!context.canUndoSpell;if(key!==spellKey){spellKey=key;spellCache=spellingOptions(context.preedit);if(context.canUndoSpell)spellCache.unshift({label:"↶ "+local("撤销","Undo"),command:"unspell",expanded:false});}return spellCache;};
  const predictions=()=>{if(seq!==englishCache){englishCache=seq;englishMatches=predictEnglish(seq);if(/^[a-z]+$/.test(seq)&&!englishMatches.includes(seq))englishMatches=[...englishMatches,seq];}return englishMatches;};
  const cased=(s:string)=>upper?s.toUpperCase():s;
  const composing=()=>!!context.preedit||!!seq||waiting;
  const words=()=>language==="英文"&&seq?predictions().slice(englishPage*16,englishPage*16+16).map(cased):context.candidates;
  const page=()=>language==="英文"?englishPage:context.page;
  const lastPage=()=>language==="英文"?(englishPage+1)*16>=predictions().length:context.lastPage;
  const canMore=()=>words().length>4||!lastPage()||page()>0;
  const resetFocus=()=>{wordIndex=0;spellIndex=0;focus="word";englishPage=0;pageMove=undefined;generation++;};
  const element=doc.createElement("div");element.dataset.dfController="single";
  const style=(el:HTMLElement,values:Partial<CSSStyleDeclaration>)=>Object.assign(el.style,values);
  style(element,{display:"flex",flexDirection:"column",flex:"1",minHeight:"0",gap:"4px",color:"#f0f4f8"});
  const top=doc.createElement("div"),modeLabel=doc.createElement("span"),modeHint=doc.createElement("span");
  style(top,{display:"flex",justifyContent:"space-between",gap:"4px",flex:"none",fontSize:"12px",lineHeight:"16px",fontWeight:"650"});
  style(modeHint,{fontSize:"10px",color:"#b7c8d7",whiteSpace:"nowrap"});top.append(modeLabel,modeHint);
  const compose=doc.createElement("div");compose.dataset.dfComposition="true";compose.setAttribute("aria-live","polite");
  style(compose,{background:"rgba(15,20,28,.65)",borderRadius:"5px",padding:"3px 6px",fontSize:"14px",lineHeight:"18px",minHeight:"18px",flex:"none",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"});
  const main=doc.createElement("div");style(main,{display:"flex",flexDirection:"column",gap:"4px",flex:"1",minHeight:"0",overflow:"hidden"});
  const help=doc.createElement("div");help.dataset.dfControllerHelp="true";
  style(help,{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:"1px 4px",fontSize:"10px",lineHeight:"13px",flex:"none",color:"#c5d0dd"});
  const bottom=doc.createElement("div"),status=doc.createElement("div"),fallback=doc.createElement("button");
  style(bottom,{display:"flex",alignItems:"center",gap:"4px",minWidth:"0",flex:"none"});
  style(status,{fontSize:"10px",color:"#bac6d4",flex:"1",overflow:"hidden",whiteSpace:"nowrap",textOverflow:"ellipsis"});
  fallback.type="button";fallback.tabIndex=-1;fallback.textContent=local("触屏九键","Touch keypad");
  style(fallback,{fontSize:"10px",minHeight:"22px",padding:"0 5px",flex:"none"});
  bindDismissTap(fallback,signal,()=>!fallback.disabled,touch);bottom.append(status,fallback);
  element.append(top,compose,main,help,bottom);
  function cell(label:string,selected:boolean,kind:string,idx:number,primary=false){
    const c=doc.createElement("div");c.textContent=label;c.title=label;c.dataset.dfSelected=String(selected);
    c.dataset.dfIndex=String(idx);c.dataset.dfKind=kind;c.dataset.dfPrimary=String(primary);
    style(c,{display:"flex",alignItems:"center",justifyContent:"center",textAlign:"center",padding:"1px 3px",minWidth:"0",minHeight:"0",overflow:"hidden",overflowWrap:"anywhere",fontSize:label.length>8?"11px":"13px",lineHeight:"1.1",fontWeight:selected||primary?"700":"500",boxSizing:"border-box",borderRadius:"5px",border:"1px solid "+(selected?"#e6f5ff":primary?"#91a9bd":"transparent"),background:selected?"#badff4":primary?"rgba(83,111,139,var(--df-key-alpha,1))":"rgba(55,68,84,var(--df-key-alpha,1))",color:selected?"#142637":"#f2f6fa"});
    return c;
  }
  function grid(cols:number,rows:number){const g=doc.createElement("div");style(g,{display:"grid",gridTemplateColumns:"repeat("+cols+",minmax(0,1fr))",gridTemplateRows:"repeat("+rows+",minmax(0,1fr))",gap:"3px",minHeight:"0",flex:"1",minWidth:"0"});return g;}
  function label(text:string){const el=doc.createElement("div");el.textContent=text;style(el,{fontSize:"10px",lineHeight:"13px",color:"#b8cadd",flex:"none"});return el;}
  const literalKeys=():string[]=>surface==="digits"?["1","2","3","4","5","6","7","8","9",".","0","/"]:surface==="symbols"?Array.from(new Set(Array.from((language==="中文"?symbolPages.join(""):symbolPages.slice(1).join(""))+"\\/@#"))):Array.from(cased(letterOrder)).concat(surface==="alphabet"?["⇧"]:[]);
  const literalCols=()=>surface==="digits"?3:surface==="symbols"?6:10;
  const utilities=()=>[
    ...(composing()?[{key:"expand",label:local("全部候选","All candidates")},{key:"clear",label:local("清空编码","Clear code")}]:[
      {key:"paste",label:local("粘贴","Paste")},{key:"digits",label:local("数字","Numbers")},{key:"symbols",label:local("符号","Symbols")},
      {key:"alphabet",label:local("精确英文","Exact ABC")},{key:"case",label:local("大小写","Letter case")},
      {key:"touch",label:local("触屏九键","Touch keypad")},...(dismiss?[{key:"close",label:local("关闭键盘","Close keyboard")}]:[])
    ])
  ];
  function render(){
    const ws=words(),spells=language==="中文"&&context.preedit?spellChoices():[];
    const next=JSON.stringify([surface,language,upper,l,armed,busy,pending,waiting,feedback,hint,seq,context.preedit,context.page,context.lastPage,context.canUndoSpell,ws,wordIndex,spellIndex,focus,englishPage,literalIndex,tabFocus,tabIndex,editing,generation,inputEpoch]);
    if(signature===next)return;signature=next;
    displayedTicket=armed&&!busy&&!waiting&&focus==="word"&&(surface==="text"||surface==="expanded")?ticket():undefined;
    element.dataset.dfSurface=surface;element.dataset.dfFocus=focus;
    modeLabel.textContent=surface==="text"||surface==="expanded"||surface==="menu"?(language==="中文"?local("中文 · 九键","Chinese · T9"):"English · T9"+(upper?" · ABC":"")):surface==="digits"?local("数字","Numbers"):surface==="symbols"?local("符号","Symbols"):surface==="refine"?local("精确补字母","Refine letters"):"ABC";
    modeHint.textContent=surface==="text"?(englishProfile?"X · T9/ABC":local("X 切换语言","X Language")):surface==="expanded"?local("全部候选","All candidates"):surface==="menu"?local("功能","Tools"):local("Y 返回文字","Y Back");
    compose.textContent=feedback||context.preedit||seq||(busy?local("正在更新…","Updating…"):local("等待输入","Ready to type"));
    compose.title=compose.textContent;
    main.replaceChildren();help.replaceChildren();
    const hints:string[]=[];
    if(waiting){main.append(label(local("A 重试提交 · B 取消待确认文字","A Retry · B Discard pending text")));hints.push(local("A 重试","A Retry"),local("B 取消","B Cancel"));}
    else if(surface==="text"){
      const row=doc.createElement("div");row.dataset.dfCandidates="compact";style(row,{display:"grid",gridTemplateColumns:"repeat("+(canMore()?5:4)+",minmax(0,1fr))",gap:"3px",height:"32px",flex:"none"});
      const start=Math.max(0,Math.floor(wordIndex/4)*4);
      for(let i=start;i<Math.min(start+4,ws.length);i++)row.append(cell(ws[i],focus==="word"&&i===wordIndex,"word",i,i===0&&page()===0));
      if(canMore())row.append(cell(local("更多","More"),focus==="more","more",-1));
      if(!ws.length)row.append(label(seq?local("无匹配 · B 修正","No match · B Edit"):local("←→ 选词","←→ Words")));
      main.append(row);
      const body=doc.createElement("div");style(body,{display:"grid",gridTemplateColumns:spells.length?"minmax(0,1fr) minmax(0,2fr)":"1fr",gap:"4px",flex:"1",minHeight:"0"});
      if(spells.length){const sp=doc.createElement("div");style(sp,{display:"flex",flexDirection:"column",gap:"3px",minHeight:"0"});
        sp.append(label(local("↑↓ 拼音 · A 锁定","↑↓ Pinyin · A Apply")));
        const shown=Math.floor(spellIndex/4)*4,sg=grid(1,4);sg.dataset.dfSpells="true";
        for(let i=shown;i<Math.min(shown+4,spells.length);i++)sg.append(cell(spells[i].label,focus==="spell"&&i===spellIndex,"spell",i));sp.append(sg);body.append(sp);}
      const keys=grid(3,3);keys.dataset.controllerSide="left";
      for(let i=0;i<9;i++){const name=i===0?(language==="中文"?local("1 分词","1 Split"):"—"):String(i+1)+" "+englishGroups[i].toUpperCase();keys.append(cell(name,armed&&i===l&&!(language==="英文"&&i===0),"code",i));}
      body.append(keys);main.append(body);
      hints.push(local("左摇杆＋LT 编码","L stick + LT Code"),local("←→ 词 · ↑↓ 拼音","←→ Words"),local("A 确认 · B 删除","A Confirm · B Delete"),local("RB 空格 · RT 回车","RB Space · RT Enter"),local("Y 数字/符号 · LB 功能","Y Characters · LB Tools"));
    }else if(surface==="expanded"){
      const g=grid(4,3);g.dataset.dfCandidates="expanded";const start=Math.floor(wordIndex/12)*12;
      for(let i=start;i<Math.min(start+12,ws.length);i++)g.append(cell(ws[i],i===wordIndex,"word",i,i===0&&page()===0));
      main.append(label(local("候选 "+(page()+1)+" 页 · "+(wordIndex+1)+"/"+ws.length,"Page "+(page()+1)+" · "+(wordIndex+1)+"/"+ws.length)),g);
      hints.push(local("十字键 浏览 · 长按连续","D-pad Browse · Hold repeat"),local("A 确认 · B 收起","A Confirm · B Back"));
    }else if(surface==="menu"){
      const items=utilities(),g=grid(2,Math.ceil(items.length/2));
      items.forEach((it,i)=>g.append(cell(it.label,i===literalIndex,"utility",i)));
      main.append(g);hints.push(local("十字键 导航","D-pad Navigate"),local("A 执行 · B 返回","A Apply · B Back"));
    }else{
      if(surface!=="refine"){
        const bar=grid(3,1);style(bar,{flex:"none",height:"24px"});tabs.forEach((t,i)=>bar.append(cell(t==="digits"?"123":t==="symbols"?local("符号","Symbols"):"ABC",tabFocus&&tabIndex===i,"tab",i,surface===t)));main.append(bar);
      }
      const keys=literalKeys(),cols=literalCols(),limit=cols*(surface==="symbols"?4:4),start=Math.floor(literalIndex/limit)*limit;
      const letters=surface==="alphabet"||surface==="refine";
      const g=grid(cols,letters?3:Math.min(4,Math.ceil((keys.length-start)/cols)));g.dataset.dfLiteral=surface;
      if(letters){
        style(g,{gridTemplateColumns:"repeat(20,minmax(0,1fr))",columnGap:"2px"});
        for(let i=0;i<keys.length;i++){
          const row=i>=19?2:i>=10?1:0,col=i-(row===2?19:row===1?10:0);
          const item=cell(keys[i],!tabFocus&&literalIndex===i,"literal",i);
          style(item,{gridRow:String(row+1),gridColumn:(row===0?1+col*2:row===1?2+col*2:3+col*2)+" / span 2",padding:"0"});
          g.append(item);
        }
      }else for(let i=start;i<Math.min(start+limit,keys.length);i++)g.append(cell(keys[i],!tabFocus&&literalIndex===i,"literal",i));
      main.append(g);
      hints.push(local("十字键 导航 · A 输入","D-pad Navigate · A Type"),local("B 删除 · Y 返回","B Delete · Y Back"));
    }
    if(busy)hints.unshift(local("更新中 · 请勿确认","Updating · wait to confirm"));
    if(hint)hints.unshift(hint);
    for(const h of hints){const el=doc.createElement("span");el.textContent=h;el.title=h;style(el,{whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"});help.append(el);}
    fallback.disabled=busy||composing();
  }
  function setStatus(value:string){value=tr(value);if(status.textContent!==value)status.textContent=value;status.title=value;}
  function resetPhysical(){displayedTicket=undefined;armed=false;buttons=[];l=4;selected=undefined;digitBurst=false;repeatKey=-1;hint="";}
  function resetLocal(){seq="";surface="text";menuReturn="text";literalIndex=0;tabFocus=false;resetFocus();suspend();render();}
  const suspend=()=>{inputEpoch++;source.reset();linux.active(false);inputReady=false;linuxOwner=false;missingSince=undefined;resetPhysical();};
  win.addEventListener("blur",suspend,{signal});doc.addEventListener("visibilitychange",()=>{if(doc.hidden)suspend();},{signal});
  function ticket():CandidateTicket|undefined{const word=words()[wordIndex];return word?{recipient:inputEpoch,generation,page:page(),index:wordIndex,label:word}:undefined;}
  function confirmWord(space=false){
    if(busy||waiting||focus==="more"||focus==="spell")return;
    const t=displayedTicket,current=ticket();if(!t||!current||!canConfirmCandidate(t,current)){hint=local("无可确认候选","No candidate to confirm");return;}
    if(language==="英文"&&seq){const value=t.label+(space?" ":"");seq="";resetFocus();surface="text";choose([value,value,false]);}
    else{surface="text";choose(["",(space?"select-space ":"select ")+t.index,true]);}
  }
  function moveWord(delta:number){
    const ws=words();if(!ws.length)return;
    const step=candidateMove(wordIndex,ws.length,page(),lastPage(),delta);focus="word";
    if(step.command){
      if(language==="英文"){englishPage+=step.command==="next"?1:-1;wordIndex=step.tail?Math.max(0,words().length-1):0;generation++;}
      else{pageMove=step.tail?"tail":"head";choose(["",step.command,true]);}
    }else wordIndex=step.index;
  }
  function goLiteral(next:LiteralSurface){surface=next;literalIndex=0;tabFocus=false;tabIndex=Math.max(0,tabs.indexOf(next));}
  function navigate(dir:NavDirection){
    if(busy||waiting)return;
    if(surface==="text"){
      if(dir==="up"||dir==="down"){
        if(language!=="中文")return;const opts=spellChoices();if(!opts.length)return;
        if(focus!=="spell"){focus="spell";spellIndex=0;}
        else spellIndex=Math.max(0,Math.min(opts.length-1,spellIndex+(dir==="up"?-1:1)));
      }else{
        if(focus==="spell")focus="word";
        if(focus==="more"){if(dir==="left")focus="word";return;}
        if(dir==="right"&&canMore()&&wordIndex===Math.min(Math.floor(wordIndex/4)*4+3,words().length-1)&&wordIndex>=0){focus="more";return;}
        moveWord(dir==="left"?-1:1);
      }
    }else if(surface==="expanded"){moveWord(dir==="left"?-1:dir==="right"?1:dir==="up"?-4:4);}
    else if(surface==="menu"){literalIndex=gridMove(literalIndex,utilities().length,2,dir);}
    else {
      const cols=literalCols();
      if(tabFocus){if(dir==="left"||dir==="right")tabIndex=Math.max(0,Math.min(2,tabIndex+(dir==="left"?-1:1)));else if(dir==="down"){tabFocus=false;literalIndex=0;}return;}
      if(dir==="up"&&literalIndex<cols&&surface!=="refine"){tabFocus=true;return;}
      literalIndex=surface==="alphabet"||surface==="refine"?alphabetMove(literalIndex,dir,surface==="alphabet"):gridMove(literalIndex,literalKeys().length,cols,dir);
    }
  }
  function confirm(){
    if(surface==="menu"){
      const op=utilities()[literalIndex]?.key;
      if(op==="expand"){surface="expanded";focus="word";return;}
      surface=menuReturn;
      if(op==="clear"){seq="";resetFocus();if(context.preedit)choose(["","clear",true]);}
      else if(op==="paste")choose(["","paste",true]);
      else if(op==="touch")touch();
      else if(op==="close")dismiss?.();
      else if(op==="case")upper=!upper;
      else if(op==="digits"||op==="symbols"||op==="alphabet")goLiteral(op);
      return;
    }
    if(surface==="text"||surface==="expanded"){
      if(focus==="more"){surface="expanded";focus="word";return;}
      if(focus==="spell"){const p=spellChoices()[spellIndex];if(p){focus="word";wordIndex=0;choose(["",p.command,true]);}return;}
      confirmWord();return;
    }
    if(tabFocus){goLiteral(tabs[tabIndex]);return;}
    const k=literalKeys()[literalIndex];if(!k)return;
    if(k==="⇧"){upper=!upper;return;}
    if(surface==="refine"){if(seq.length<48){seq+=k.toLowerCase();resetFocus();}else hint=local("编码已达上限","Code limit reached");}
    else choose([k,k,false]);
  }
  function back(){
    if(seq){seq=seq.slice(0,-1);resetFocus();return;}
    if(surface==="refine")return;
    choose(["","back",true]);
  }
  function operate(index:number){
    if(nav[index]){navigate(nav[index]);return;}
    const button=physical[index];if(!button)return;
    // English-only X toggles the direct ABC layout without losing a composition.
    if(!busy&&!waiting&&button==="X"&&englishProfile&&surface==="alphabet"){surface="text";return;}
    const intent=resolveSingleStickIntent(button,{surface,composing:composing(),english:language==="英文",busy,waiting,canContinueCode:digitBurst&&!waiting&&language==="中文",spellFocused:focus==="spell"||focus==="more"});
    switch(intent){
      case "code":
        if(language==="英文"){if(l===0||seq.length>=48)return;seq+=String(l+1);resetFocus();}
        else if(pending<24){resetFocus();digitBurst=true;choose(["",String(l+1),true]);}
        else hint=local("输入队列已满","Input queue full");
        break;
      case "confirm":confirm();break;
      case "backspace":back();break;
      case "return":surface=surface==="menu"?menuReturn:"text";focus="word";tabFocus=false;break;
      case "retry":choose(["","retry",true]);break;
      case "confirmSpace":confirmWord(true);break;
      case "space":choose([" "," ",false]);break;
      case "enter":choose(["","enter",true]);break;
      case "language":if(englishProfile)goLiteral("alphabet");else{language=language==="中文"?"英文":"中文";lastLanguage=language;upper=false;resetFocus();}break;
      case "panel":goLiteral("digits");break;
      case "refine":goLiteral("refine");break;
      case "menu":menuReturn=surface;surface="menu";literalIndex=0;break;
      case "none":
        if(!busy&&composing()&&(button==="RT"||button==="X"||button==="Y"))hint=local("请先确认或删除当前编码","Confirm or delete current code first");
        break;
    }
  }
  function domain(){return surface+"|"+(composing()?"composition":"text")+"|"+(context.canUndoSpell?"locked":"normal")+"|"+waiting;}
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
    l=direction(pad.axes[0],pad.axes[1],l);
    const current=pad.buttons,now=win.performance.now();
    if(!armed){armed=l===4&&current.every(b=>!b);buttons=current.slice();}
    else{
      const pressed=current.map((b,i)=>b&&!buttons[i]);buttons=current.slice();
      const indices=pressed.map((v,i)=>v?i:-1).filter(i=>i>=0);
      if(indices.length===1){const i=indices[0];hint="";repeatKey=-1;
        const before=domain();
        if((i===1||nav[i])&&!busy){repeatKey=i;repeatAt=now+420;repeatDomain=before;}
        operate(i);
      }else if(indices.length>1)repeatKey=-1;
      else if(repeatKey>=0){
        if(!current[repeatKey]||repeatDomain!==domain())repeatKey=-1;
        else if(!busy&&now>=repeatAt){repeatAt=now+110;operate(repeatKey);}
      }
    }
    setStatus(hint||(busy?"正在更新 · "+pending+" 待处理":armed?(sourceName==="steam"?"Steam 手柄已就绪":sourceName==="linux"?(pad.id.startsWith("hid")?"HID 手柄已就绪":pad.id.startsWith("snapshot:")?"Linux 状态手柄已就绪":"Linux 手柄已就绪"):"手柄已就绪"):"请松开按键并让摇杆回中"));
    render();
  }
  signal.addEventListener("abort",()=>{win.cancelAnimationFrame(raf);resetPhysical();},{once:true});
  render();raf=win.requestAnimationFrame(tick);
  return {element,resetLocal,ready:()=>inputReady&&armed,update(c:Context,p:number,n:string,w:boolean){
    const changed=c.preedit!==context.preedit||c.page!==context.page||JSON.stringify(c.candidates)!==JSON.stringify(context.candidates)||c.canUndoSpell!==context.canUndoSpell;
    const oldPage=context.page;context=c;
    if(changed){generation++;spellIndex=0;focus="word";
      if(pageMove&&c.page!==oldPage){wordIndex=pageMove==="tail"?Math.max(0,c.candidates.length-1):0;pageMove=undefined;}else wordIndex=0;
      if(!c.preedit&&language==="中文"&&surface==="expanded")surface="text";
    }
    if(!p)pageMove=undefined;
    if(waiting!==w){generation++;repeatKey=-1;}
    pending=p;busy=p>0;if(!busy)digitBurst=false;feedback=n;waiting=w;render();
  },setEditing(v:boolean){if(editing!==v){editing=v;suspend();}render();}};
}
