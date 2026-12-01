import { translator } from "./i18n.ts";
import type { Locale } from "./i18n.ts";
import { predictEnglish } from "./english-predict.ts";
import { spellingOptions } from "./spelling.ts";
import { bindDismissTap } from "./interaction.ts";
export type Context = { ok: boolean; preedit: string; candidates: string[]; page: number; lastPage: boolean; commit: string; canUndoSpell?: boolean };
type ImeResult = { status: string; stopped?: boolean };
export type Ime = {
  open(learning: boolean, owner: string, packId?: string): Promise<ImeResult & { token?: string }>;
  action(token: string, command: string): Promise<ImeResult & { context?: Context }>;
  cancel(owner: string): Promise<ImeResult>;
  close(token: string, keepWarm?: boolean): Promise<ImeResult>;
  purgeIdle?(): Promise<ImeResult>;
};
export const emptyContext: Context = { ok: true, preedit: "", candidates: [], page: 0, lastPage: true, commit: "" };
type Mode = "中" | "EN" | "123" | "符";
type MainMode = "中" | "EN";
export type KeypadMode = {mode:Mode;mainMode:MainMode;uppercase:boolean;symbolPage:number;englishExact?:boolean;englishSequence?:string;englishPage?:number};
type Key = [text: string, value: string, action: boolean];
const chinese: Key[] = [
  ["1 分词", "1", true], ["2 ABC", "2", true], ["3 DEF", "3", true], ["⌫", "back", true],
  ["4 GHI", "4", true], ["5 JKL", "5", true], ["6 MNO", "6", true], ["重输", "clear", true],
  ["7 PQRS", "7", true], ["8 TUV", "8", true], ["9 WXYZ", "9", true], ["↵", "enter", true],
];
const englishT9: Key[] = [["⇧","shift",true],...chinese.slice(1)];
const literal = (chars: string): Key[] => Array.from(chars, char => [char, char, false]);
export const symbolPages = ["，。？！：；、@#（）《》—",".,?!:;'\"/\\@#-()&","$%*[]{}<>_=+|~`^"];
const symbolCategories = ["中文符号","英文符号","更多符号"] as const;
const englishNumbers = [...literal("1234567890.-+,:/\\"), ["⌫", "back", true] as Key, ["↵", "enter", true] as Key];
const layouts: Record<Mode, Key[]> = {
  中: chinese, EN: [...literal("qwertyuiopasdfghjklzxcvbnm"), ["⌫", "back", true], ["↵", "enter", true]],
  "123": [...literal("1234567890.-+，。/\\"), ["⌫", "back", true], ["↵", "enter", true]],
  符: [...literal("，。？！：；、@#（）《》—"), ["⌫", "back", true], ["↵", "enter", true]],
};

export function keypad(doc: Document, submit: (key: Key, held?: () => boolean) => void, switchNative: () => void,
    signal: AbortSignal, onKeysChanged: () => void, initial?:KeypadMode,
    controls?:{dismiss?:()=>boolean;editing:boolean;setEditing?:(value:boolean)=>void;locale?:Locale}) {
  const englishProfile=controls?.locale==="en",tr=translator(controls?.locale);
  let mode: Mode = englishProfile?(initial?.mode==="123"||initial?.mode==="符"?initial.mode:"EN"):(initial?.mode??"中");
  let mainMode: MainMode = englishProfile?"EN":initial?.mainMode??(mode==="EN"?"EN":"中");
  let uppercase = initial?.uppercase??false, symbolPage = initial?.symbolPage??0;
  let cancelHold: (() => void) | undefined;
  let state = emptyContext;
  let englishExact=englishProfile?(initial?.mode==="EN"&&initial?.englishExact===true):true, englishSequence=mode==="EN"&&!englishExact?initial?.englishSequence??"":"", englishPage=initial?.englishPage??0;
  let englishCache="",englishMatches:string[]=[];
  const englishPredicting=()=>mode==="EN"&&!englishExact;
  const cased=(word:string)=>uppercase?word.toUpperCase():word;
  const predictions=()=>{if(englishCache!==englishSequence){englishCache=englishSequence;englishMatches=predictEnglish(englishSequence);}return englishMatches;};
  function displayState():Context {
    if(!englishPredicting()||!englishSequence)return state;
    const words=predictions();const page=Math.max(0,Math.min(englishPage,Math.ceil(words.length/16)-1));
    return {...emptyContext,preedit:englishSequence,candidates:words.slice(page*16,page*16+16).map(cased),page,lastPage:(page+1)*16>=words.length};
  }
  function clearEnglish(){englishSequence="";englishPage=0;notice="";expanded=false;}
  function choose(key:Key,held?:()=>boolean){
    const [,value,action]=key;
    if(!englishPredicting()||awaiting){submit(key,held);return;}
    if(held&&!held())return;
    if(value==="shift"&&action){if(!busy){uppercase=!uppercase;drawKeys();render();}return;}
    if(action&&/^[2-9]$/.test(value)){
      if(!busy&&englishSequence.length<48){englishSequence+=value;englishPage=0;notice="";render();}return;
    }
    if(!englishSequence){submit(key,held);return;}
    if(busy)return;
    if(action&&value==="back"){englishSequence=englishSequence.slice(0,-1);englishPage=0;notice="";render();return;}
    if(action&&value==="clear"){clearEnglish();render();return;}
    if(action&&(value==="prev"||value==="next")){englishPage=Math.max(0,Math.min(Math.max(0,Math.ceil(predictions().length/16)-1),englishPage+(value==="next"?1:-1)));render();return;}
    if(action&&(value.startsWith("select ")||value==="space"||value==="enter")){
      const index=value.startsWith("select ")?Number(value.slice(7)):0;
      const word=displayState().candidates[index];
      if(!word){notice="无匹配，请删除或重输";render();return;}
      clearEnglish();render();submit([word,word,false]);return;
    }
    notice="请先选词或重输";render();
  }
  let busy = false;
  let notice = "";
  let awaiting = false;
  let lastSpelling = "";
  let expanded = false, tools = false;
  let editing=controls?.editing??false;
  let lastCandidates = "";
  const body = doc.createElement("div");
  body.className = "df-body";
  const footer = doc.createElement("footer");
  footer.className = "df-footer";
  const expandedArea = doc.createElement("div");
  expandedArea.className = "df-expanded";
  const toolArea = doc.createElement("div");
  toolArea.className = "df-tools";
  const bar = doc.createElement("header");
  const candidate = doc.createElement("div");
  const choices = doc.createElement("div");
  choices.className = "df-spell-choices";
  const keys = doc.createElement("div");
  const editor = doc.createElement("span");
  const modeButtons = new Map<Mode, HTMLButtonElement>();
  bar.className = "df-bar";
  candidate.className = "df-candidates";
  keys.className = "df-keys";
  editor.className = "df-composing";
  editor.setAttribute("aria-live", "polite");
  const win = doc.defaultView!;
  const stopRepeat = () => cancelHold?.();
  signal.addEventListener("abort", stopRepeat, { once: true });
  doc.addEventListener("visibilitychange", () => { if (doc.hidden) stopRepeat(); }, { signal });

  function button(label: string, click: () => void) {
    const element = doc.createElement("button");
    element.type = "button";
    element.tabIndex = -1;
    element.textContent = tr(label);
    // A trusted pointer tap is authoritative. Some CEF builds omit the synthetic
    // click after touch or report detail=0; never count pointerup + click twice.
    let tap: { id: number; x: number; y: number } | undefined;
    element.onpointerdown = event => {
      if (event.isTrusted && event.isPrimary && event.button === 0 && !signal.aborted && !element.disabled)
        tap = { id: event.pointerId, x: event.clientX, y: event.clientY };
    };
    element.onpointercancel = () => { tap = undefined; };
    element.onpointerup = event => {
      const press = tap;
      tap = undefined;
      if (!press || press.id !== event.pointerId || !event.isTrusted || signal.aborted || element.disabled ||
          Math.hypot(event.clientX - press.x, event.clientY - press.y) > 12) return;
      const rect = element.getBoundingClientRect();
      if (event.clientX >= rect.left && event.clientX < rect.right && event.clientY >= rect.top && event.clientY < rect.bottom) click();
    };
    return element;
  }
  function changeMode(name: Mode) {
    stopRepeat();
    if (mode === name || busy) return;
    if (displayState().preedit || awaiting) { notice = "请先选词或重输"; render(); return; }
    notice = ""; mode = name; expanded = false; tools = false;
    if (name === "中" || name === "EN") mainMode = name;
    if (name === "符") symbolPage = mainMode === "EN" ? 1 : 0;
    drawKeys(); render();
  }
  const menu = button("⋯", () => { tools = !tools; expanded = false; render(); onKeysChanged(); });
  menu.setAttribute("aria-label", tr("键盘工具"));
  const paste = button("粘贴", () => { if (!busy) choose(["粘贴", "paste", true]); });
  paste.classList.add("df-paste");
  const hide=doc.createElement("button");hide.type="button";hide.tabIndex=-1;hide.textContent="⌄";
  bindDismissTap(hide,signal,()=>!busy&&!hide.disabled&&!hide.hidden,()=>{
    stopRepeat();if(!controls?.dismiss?.()){notice="无法关闭，请使用系统快捷键";render();}
  });
  hide.setAttribute("aria-label",tr("收起键盘"));hide.title=tr("收起键盘（不发送回车）");hide.className="df-hide";
  hide.hidden=!controls?.dismiss;
  const candidateBack=backspace(["⌫","back",true],()=>expanded&&!!displayState().preedit);
  candidateBack.setAttribute("aria-label",tr("删除拼音"));candidateBack.className="df-candidate-edit";
  const candidateClear=button("重输",()=>{if(!busy&&displayState().preedit)choose(["重输","clear",true]);});
  candidateClear.setAttribute("aria-label",tr("重输拼音"));candidateClear.className="df-candidate-edit";
  const pageNumber=doc.createElement("span");pageNumber.className="df-page-number";pageNumber.hidden=true;
  bar.append(editor, paste, menu, pageNumber, hide);
  const selectionFooter=doc.createElement("footer");selectionFooter.className="df-selection-footer";selectionFooter.hidden=true;
  const pagePrev=button("‹",()=>{if(!busy&&displayState().page>0)choose(["","prev",true]);});pagePrev.setAttribute("aria-label",tr("上一页"));
  const pageNext=button("›",()=>{if(!busy&&!displayState().lastPage)choose(["","next",true]);});pageNext.setAttribute("aria-label",tr("下一页"));
  const returnKeys=button("返回九键",()=>{stopRepeat();expanded=false;render();onKeysChanged();});
  returnKeys.setAttribute("aria-label",tr("收起候选"));returnKeys.className="df-return-keys";
  selectionFooter.append(pagePrev,pageNext,candidateClear,candidateBack,returnKeys);
  // Horizontal swipe pages candidates; vertical movement retains native scrolling.
  let swipe:{id:number;x:number;y:number}|undefined;
  expandedArea.addEventListener("pointerdown",e=>{swipe=e.isTrusted&&e.isPrimary&&e.button===0&&!busy?{id:e.pointerId,x:e.clientX,y:e.clientY}:undefined;},{signal});
  expandedArea.addEventListener("pointercancel",()=>{swipe=undefined;},{signal});
  expandedArea.addEventListener("pointerup",e=>{
    const start=swipe;swipe=undefined;
    if(!start||start.id!==e.pointerId||!e.isTrusted||busy||!expanded)return;
    const dx=e.clientX-start.x,dy=e.clientY-start.y;
    if(Math.abs(dx)<40||Math.abs(dx)<Math.abs(dy)*1.6)return;
    if(dx<0&&!displayState().lastPage)choose(["","next",true]);
    else if(dx>0&&displayState().page>0)choose(["","prev",true]);
  },{signal});
  for (const name of ["123", "EN", "符"] as Mode[]) {
    const control = button(name === "EN" ? "中/英" : name, () => {
      if(name==="EN"&&englishProfile){if(mode!=="EN"){changeMode("EN");return;}if(busy||displayState().preedit||awaiting){notice="请先选词或重输";render();return;}stopRepeat();englishExact=!englishExact;notice="";drawKeys();render();return;}
      changeMode(mode === name ? (name === "EN" ? "中" : mainMode) : name);
    });
    control.setAttribute("aria-label", englishProfile&&name==="EN"?"Switch English layout":tr(name));
    modeButtons.set(name, control);
  }
  const space = button("空格", () => choose(["空格", mode === "中" || englishPredicting() ? "space" : " ", mode === "中" || englishPredicting()]));
  space.className = "df-space";
  footer.append(modeButtons.get("123")!, modeButtons.get("EN")!, space, modeButtons.get("符")!);
  const adjust=button(editing?"完成位置与尺寸调整":"调整键盘位置与尺寸",()=>{
    if(busy||!controls?.setEditing)return;
    stopRepeat();controls.setEditing(!editing);
  });
  adjust.hidden=!controls?.setEditing;
  toolArea.append(adjust,button("原生键盘", () => { if (displayState().preedit || awaiting) { notice = "请先选词或重输"; render(); return; } stopRepeat(); switchNative(); }),
    button("返回键盘", () => { tools = false; render(); onKeysChanged(); }));
  choices.setAttribute("aria-label", tr("拼音与标点"));
  body.append(choices, keys, expandedArea, toolArea);

  function backspace(key: Key, allowed=()=>true) {
    let suppressClick = false;
    const element = button(key[0], () => { if (!suppressClick && allowed()) choose(key); });
    element.style.touchAction = "none";
    element.addEventListener("contextmenu", event => event.preventDefault(), { signal });
    element.addEventListener("pointerdown", event => {
      if (!event.isTrusted || !event.isPrimary || event.button !== 0 || !allowed()) return;
      stopRepeat();
      suppressClick = false;
      const pointer = event.pointerId;
      try {
        element.setPointerCapture(pointer);
      } catch {
        return;
      }
      const gesture = new AbortController();
      const held = () => !gesture.signal.aborted;
      let timer = win.setTimeout(repeat, 450);
      function stop() {
        gesture.abort();
        win.clearTimeout(timer);
        cancelHold = undefined;
        if (element.hasPointerCapture(pointer)) element.releasePointerCapture(pointer);
      }
      function repeat() {
        if (!held()) return;
        if(!allowed()){stopRepeat();return;}
        suppressClick = true;
        if (!busy) choose(key, ()=>held()&&allowed());
        if (held()) timer = win.setTimeout(repeat, 90);
      }
      cancelHold = () => { suppressClick = true; stop(); };
      for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
        element.addEventListener(name, end => {
          if (end.pointerId !== pointer) return;
          if (name !== "pointerup") suppressClick = true;
          stop();
        }, { signal: gesture.signal });
      }
      element.addEventListener("pointermove", move => {
        if (move.pointerId !== pointer) return;
        const rect = element.getBoundingClientRect();
        if (move.clientX < rect.left || move.clientX >= rect.right || move.clientY < rect.top || move.clientY >= rect.bottom)
          stopRepeat();
      }, { signal: gesture.signal });
    }, { signal });
    return element;
  }

  function drawKeys() {
    keys.dataset.language = mode;
    keys.dataset.englishLayout=englishExact?"qwerty":"t9";
    const layout = englishPredicting() ? englishT9 : mode === "符" ? [...literal(symbolPages[symbolPage]), ["⌫","back",true] as Key, ["↵","enter",true] as Key] : mode === "123" && mainMode === "EN" ? englishNumbers : layouts[mode];
    const controls = layout.map(([label, value, action]) => {
      const letter = mode === "EN" && uppercase && /^[a-z]$/.test(value);
      const key: Key = letter ? [label.toUpperCase(), value.toUpperCase(), action] : [label, value, action];
      const element = value === "back" ? backspace(key) : button(key[0], () => choose(key));
      if ((mode === "中" || englishPredicting()) && /^[1-9]$/.test(value)) {
        const [number, ...letters] = label.split(" ");
        const small = doc.createElement("small"); small.textContent = number;
        const text = doc.createElement("span"); text.textContent = letters.join(" ");
        element.replaceChildren(small, text); element.setAttribute("aria-label", tr(label));
        element.classList.add("df-digit");
      } else element.classList.add("df-utility");
      if(value==="shift"){element.setAttribute("aria-label",tr("英文大写"));element.setAttribute("aria-pressed",String(uppercase));}
      if (value === "enter") { element.classList.add("df-enter"); element.setAttribute("aria-label", tr("回车")); }
      if (value === "back") element.setAttribute("aria-label", "⌫");
      return element;
    });
    if (mode === "EN" && englishExact) {
      const shift = button("⇧", () => { stopRepeat(); uppercase = !uppercase; drawKeys(); });
      shift.setAttribute("aria-label", tr("英文大写"));
      shift.setAttribute("aria-pressed", String(uppercase));
      controls.splice(19, 0, shift);
      controls.forEach((control, index) => {
        const row = index < 10 ? 1 : index < 19 ? 2 : 3;
        const col = row === 1 ? 1 + index * 2 : row === 2 ? 2 + (index - 10) * 2 : 1 + (index - 19) * 2;
        control.style.gridRow = String(row); control.style.gridColumn = `${col} / span 2`;
      });
    }
    keys.replaceChildren(...controls);
    onKeysChanged();
  }

  function render() {
    const state=displayState();
    const englishMode=englishPredicting();
    paste.disabled = busy||!!englishSequence;
    hide.disabled = busy;
    adjust.disabled = busy;
    adjust.textContent=tr(editing?"完成位置与尺寸调整":"调整键盘位置与尺寸");
    adjust.setAttribute("aria-pressed",String(editing));
    for (const [name, control] of modeButtons) {
      control.setAttribute("aria-pressed", String(name === mode));
      const returnLabel = mainMode === "EN" ? (englishProfile&&!englishExact?"T9":"ABC") : "中文";
      control.textContent = englishProfile&&name==="EN"?(mode==="EN"?(englishExact?"T9":"ABC"):(englishExact?"ABC":"T9")):tr(name === "EN" ? (mode === "EN" ? "中文" : (mode !== "中" && mainMode === "EN" ? "ABC" : "中/英")) : name === "符" ? (mode === "符" ? returnLabel : "符号") : (mode === "123" ? returnLabel : "123"));
    }
    if (!state.preedit || (mode !== "中"&&!englishMode) || awaiting) {if(expanded)stopRepeat();expanded=false;}
    const selecting=expanded&&!tools;
    paste.hidden=selecting;menu.hidden=selecting;
    selectionFooter.hidden=!selecting;
    candidate.hidden=selecting;
    pageNumber.hidden=!selecting;pageNumber.textContent=tr("第 "+(state.page+1)+" 页");
    pagePrev.disabled=busy||state.page===0;pageNext.disabled=busy||state.lastPage;
    candidateBack.disabled=busy;candidateClear.disabled=busy;
    returnKeys.disabled=busy;
    body.dataset.selecting=String(selecting);
    editor.textContent = tr(notice) || state.preedit || tr( (mode === "中" ? "中文 · 九键" : mode === "EN" ? (englishMode?"English · 九键":"English · ABC") : mode === "123" ? "数字" : "符号"));
    editor.title = [state.preedit, tr(notice)].filter(Boolean).join(" · ");
    const chineseMode = mode === "中";
    keys.hidden = expanded || tools;
    choices.hidden = !chineseMode || tools;
    body.dataset.tools = String(tools);
    expandedArea.hidden = !expanded || tools;
    toolArea.hidden = !tools;
    body.dataset.language = mode;
    choices.dataset.composing = String(Boolean(state.preedit));
    body.dataset.expanded = String(expanded || tools);
    menu.setAttribute("aria-pressed", String(tools));
    // Same physical keys stay in place. The rail changes role only when composition changes.
    const signature = chineseMode ? state.preedit + "|" + Boolean(state.canUndoSpell) : "";
    if (signature !== lastSpelling) {
      lastSpelling = signature;
      choices.replaceChildren();
      if (state.preedit && chineseMode) {
        const options = spellingOptions(state.preedit);
        for (const option of options) {
          const control = button(option.label, () => { if (!busy) choose(["", option.command, true]); });
          choices.append(control);
        }
        if (state.canUndoSpell) {
          const undo = button("↶", () => { if (!busy) choose(["", "unspell", true]); });
          undo.setAttribute("aria-label", tr("撤销拼音选择"));
          choices.prepend(undo);
        }
        if (!choices.children.length) { const label = doc.createElement("span"); label.textContent = tr("已选拼音"); choices.append(label); }
      } else for (const mark of ["/", "，", "。", "？", "！"]) choices.append(button(mark, () => choose([mark, mark, false])));
      choices.scrollTop = 0;
    }
    for (const control of choices.querySelectorAll("button")) control.disabled = busy && Boolean(state.preedit);
    const cs = JSON.stringify([state.preedit, state.candidates, state.page, state.lastPage, expanded, tools, mode, symbolPage,awaiting,englishExact,uppercase]);
    if (cs !== lastCandidates) {
      lastCandidates = cs;
      candidate.replaceChildren(); expandedArea.replaceChildren();
      const words = doc.createElement("div"); words.className = "df-words";
      const more = button("⌄", () => { if (busy || !state.candidates.length) return; stopRepeat(); expanded = true; tools = false; render(); onKeysChanged(); });
      more.setAttribute("aria-label",tr("展开候选")); more.disabled = awaiting || !state.candidates.length;
      if (awaiting) { words.append(button("确认待提交文字",()=>{if(!busy)choose(["","retry",true]);})); }
      else if ((chineseMode||englishMode) && state.candidates.length) {
        state.candidates.forEach((label, index) => {
          const word = button(label, () => { if (!busy) choose(["", "select " + index, true]); });
          word.title = label;
          if (index === 0) word.classList.add("df-first");
          if (!expanded) words.append(word);
          if (expanded) {
            const item = button(label, () => { if (!busy) choose(["", "select " + index, true]); });
            item.title = label;
            const length=Array.from(label).reduce((n,ch)=>n+(/[\x00-\x7f]/.test(ch)?0.55:1),0);
            item.style.gridColumn="span "+Math.max(1,Math.min(4,Math.ceil(length/3)));
            if(index===0)item.classList.add("df-first");
            expandedArea.append(item);
          }
        });
      } else { const hint = doc.createElement("span"); hint.className = "df-hint"; hint.textContent = tr(chineseMode ? (state.preedit ? "请选择拼音" : "输入拼音后选词") : englishMode ? (state.preedit?"无匹配，删除或重输":"输入编码后选词") : "直接输入"); words.append(hint); }
      if (mode === "符" && !awaiting) {
        for (const [index,category] of symbolCategories.entries()) {
          const tab=button(["中文","英文","更多"][index],()=>{
            if(busy||symbolPage===index)return;
            stopRepeat();symbolPage=index;drawKeys();render();onKeysChanged();
          });
          tab.className="df-symbol-tab";
          tab.setAttribute("aria-label",tr(category));
          tab.setAttribute("aria-pressed",String(symbolPage===index));
          candidate.append(tab);
        }
      } else {
        candidate.append(words,more);

      }
      expandedArea.scrollTop=0;
    }
    for (const word of candidate.querySelectorAll<HTMLButtonElement>(".df-words button")) word.disabled = busy;
    for (const word of expandedArea.querySelectorAll<HTMLButtonElement>(":scope > button")) word.disabled = busy;

  }

  drawKeys();
  render();
  return { bar, candidate, body, footer, selectionFooter, stopRepeat, setEditing(value:boolean) { editing=value;tools=false;render();onKeysChanged(); }, modeState:()=>({mode,mainMode,uppercase,symbolPage,englishExact,englishSequence,englishPage}), resetEnglish(){clearEnglish();render();}, update(context: Context, pending: boolean, feedback = "", waiting = false) {
    state = context; busy = pending; notice = feedback; awaiting=waiting; if(waiting&&englishSequence)clearEnglish();render();
  } };
}
