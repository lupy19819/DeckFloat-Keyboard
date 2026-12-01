import test from "node:test";
import assert from "node:assert/strict";
import {direction,transition,candidateIndex,bankStep,literalGroups} from "../src/product/controller-core.ts";
import type {State} from "../src/product/controller-core.ts";
const frame=(left=4,right=4,...held:number[])=>({left,right,buttons:Array.from({length:17},(_,i)=>held.includes(i))});
const initial=():State=>({armed:false,buttons:[],action:null});
test("nine spatial positions",()=>{for(const [x,y,n] of [[-1,-1,0],[0,-1,1],[1,-1,2],[-1,0,3],[0,0,4],[1,0,5],[-1,1,6],[0,1,7],[1,1,8]])assert.equal(direction(x,y,4),n);});
test("radial hysteresis and invalid axis",()=>{assert.equal(direction(.5,0,4),4);assert.equal(direction(.5,0,5),5);assert.equal(direction(.3,0,5),4);assert.equal(direction(NaN,0,5),4);});
test("held triggers do not commit on entry, neutral arms",()=>{let s=transition(initial(),frame(4,4,6),true);assert.equal(s.armed,false);s=transition(s,frame(),true);assert.equal(s.armed,true);s=transition(s,frame(5,4,6),true);assert.equal(s.action,"digit");s=transition(s,frame(5,4,6),true);assert.equal(s.action,null);});
test("same direction repeats without recenter after busy",()=>{let s=transition(initial(),frame(),true);s=transition(s,frame(5,4,6),true);assert.equal(s.action,"digit");s=transition(s,frame(5,4),true,true);assert.equal(s.action,null);s=transition(s,frame(5,4,6),true);assert.equal(s.action,"digit");});
test("busy candidate selection not replayed",()=>{let s=transition(initial(),frame(),true);s=transition(s,frame(4,1,7),true,true);assert.equal(s.action,null);s=transition(s,frame(4,1,7),true);assert.equal(s.action,null);s=transition(s,frame(4,1),true);s=transition(s,frame(4,1,7),true);assert.equal(s.action,"candidate");});
test("simultaneous presses and disabled state do not commit",()=>{let s=transition(initial(),frame(),true);s=transition(s,frame(4,4,6,7),true);assert.equal(s.action,null);s=transition(s,frame(4,4,0),false);assert.equal(s.armed,false);s=transition(s,frame(4,4,0),true);assert.equal(s.action,null);});

test("legacy settings unchanged; controller opt-in persisted and invalid mode ignored",async()=>{const {defaults,loadSettings,saveSettings}=await import("../src/product/settings.ts");let raw="";const storage={getItem:()=>raw,setItem:(_k:string,v:string)=>{raw=v}};const legacy={...defaults,enabled:true,layout:"t9" as const};saveSettings(storage,legacy);assert.deepEqual(loadSettings(storage),legacy);saveSettings(storage,{...legacy,interaction:"controller"});assert.equal(loadSettings(storage).interaction,"controller");saveSettings(storage,{...legacy,layout:"native",interaction:"controller"});assert.equal(loadSettings(storage).interaction,undefined);});

test("all sixteen Rime candidates reachable exactly once; center-first bank",()=>{const all=[];for(let bank=0;bank<2;bank++)for(let pos=0;pos<9;pos++){const i=candidateIndex(bank,pos,16);if(i!==undefined)all.push(i);}assert.deepEqual(all.sort((a,b)=>a-b),Array.from({length:16},(_,i)=>i));assert.equal(candidateIndex(0,4,16),0);assert.equal(candidateIndex(1,4,16),9);assert.equal(candidateIndex(1,7,16),undefined);});
test("local banks before engine paging, reverse returns tail",()=>{assert.deepEqual(bankStep(0,16,0,false,1),{bank:1});assert.deepEqual(bankStep(1,16,0,false,1),{bank:0,command:"next"});assert.deepEqual(bankStep(1,16,0,false,-1),{bank:0});assert.deepEqual(bankStep(0,1,1,true,-1),{bank:0,command:"prev",tail:true});assert.deepEqual(bankStep(1,16,0,true,1),{bank:1});});

test("busy code burst accepts only independent LT edges; no delayed candidate",()=>{let s=transition(initial(),frame(),true);s=transition(s,frame(5,4,6),true,true,true);assert.equal(s.action,"digit");s=transition(s,frame(5,4,6),true,true,true);assert.equal(s.action,null);s=transition(s,frame(),true,true,true);s=transition(s,frame(4,4,7),true,true,true);assert.equal(s.action,null);s=transition(s,frame(4,4,7),true);assert.equal(s.action,null);});
test("direct groups cover letters, digits and symbols exactly",()=>{assert.equal(literalGroups("英文",false,"").join(""),"abcdefghijklmnopqrstuvwxyz");assert.equal(literalGroups("英文",true,"").join(""),"ABCDEFGHIJKLMNOPQRSTUVWXYZ");assert.equal(literalGroups("数字",false,"").join(""),"1023456789");const chars="/\\@#-()&";assert.equal(literalGroups("符号",false,chars).join(""),chars);});

import {modeAfter,exactSlots} from "../src/product/controller-core.ts";
import {predictEnglish} from "../src/product/english-predict.ts";
test("short language toggle and temporary numeric overlay",()=>{assert.deepEqual(modeAfter("中文",false,100),{language:"英文",numeric:false});assert.deepEqual(modeAfter("英文",false,400),{language:"英文",numeric:true});assert.deepEqual(modeAfter("英文",true,400),{language:"英文",numeric:false});assert.deepEqual(exactSlots("pqrs"),["","q","","p","","r","","s",""]);});
test("English exact and prefix predictions with mixed constraints",()=>{const p=predictEnglish("43");for(const w of ["he","if","hello","help"])assert.ok(p.includes(w),w);const q=predictEnglish("4663");assert.ok(q.includes("home"));assert.ok(q.includes("good"));assert.ok(predictEnglish("46m3").includes("home"));assert.ok(!predictEnglish("46m3").includes("good"));assert.deepEqual(predictEnglish("000"),[]);});

test("all English letter groups use conventional T9 codes",()=>{for(const [code,letters] of Object.entries({"2":"abc","3":"def","4":"ghi","5":"jkl","6":"mno","7":"pqrs","8":"tuv","9":"wxyz"})){const p=predictEnglish(code,90);assert.ok(p.length>0);assert.ok(p.every(word=>letters.includes(word[0])));}});

test("frequent exact words and useful completions share the first candidate page",()=>{const top=predictEnglish("43",9);assert.equal(top[0],"he");for(const word of ["if","hello","help","here"])assert.ok(top.includes(word),word);assert.ok(!top.includes("gd"));assert.ok(!top.includes("hd"));assert.deepEqual(predictEnglish("4663",2),["good","home"]);assert.equal(predictEnglish("43556",1)[0],"hello");assert.equal(predictEnglish("752937",1)[0],"player");});
test("English ranking preserves every mixed constraint and bounded unique results",()=>{for(const seq of ["46m3","4e","h3","968","9","23","5"]){const p=predictEnglish(seq);assert.ok(p.length>0&&p.length<=90);assert.equal(new Set(p).size,p.length);for(const word of p)assert.ok(Array.from(seq).every((c,i)=>c===word[i]||c==="22233344455566677778889999"[word.charCodeAt(i)-97]),seq+" "+word);}assert.deepEqual(predictEnglish("999999999"),[]);assert.deepEqual(predictEnglish("43",0),[]);});

test("locale preference persists without changing legacy defaults",async()=>{const {defaults,loadSettings,saveSettings}=await import("../src/product/settings.ts");let raw="";const storage={getItem:()=>raw,setItem:(_k:string,v:string)=>{raw=v}};saveSettings(storage,{...defaults,locale:"en"});assert.equal(loadSettings(storage).locale,"en");saveSettings(storage,{...defaults,locale:"zh-CN"});assert.equal(loadSettings(storage).locale,"zh-CN");});

import {steamFrame,controllerSource} from "../src/product/controller-source.ts";
test("Steam state normalizes signed axes and Valve button masks",()=>{const base={unControllerIndex:0,ulButtons:0,sLeftStickX:-32768,sLeftStickY:32767,sRightStickX:32767,sRightStickY:-32768};const p=steamFrame(base)!;assert.deepEqual(p.axes,[-1,-1,1,1]);for(const [index,mask] of [[0,0x80],[1,0x20],[2,0x40],[3,0x10],[4,8],[5,4],[6,2],[7,1],[10,0x400000],[12,0x100],[13,0x800],[14,0x400],[15,0x200]]){const f=steamFrame({...base,ulButtons:mask})!;assert.equal(f.buttons[index],true);assert.equal(f.buttons.filter(Boolean).length,1);}assert.equal(steamFrame({...base,sLeftStickX:NaN}),undefined);});

test("malformed native stream falls back to a single browser controller and stays isolated",()=>{
  let clock=0,cb:(changes:unknown)=>void=()=>{},unregistered=0;
  const pad={id:"test",index:0,connected:true,mapping:"standard",axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
  let pads=[pad];
  const win={performance:{now:()=>clock},navigator:{getGamepads:()=>pads}} as unknown as Window;
  const abort=new AbortController();
  const source=controllerSource(win,abort.signal,{RegisterForControllerStateChanges(callback){cb=callback;return {unregister(){unregistered++;}};}});
  const neutral={unControllerIndex:0,ulButtons:0,sLeftStickX:0,sLeftStickY:0,sRightStickX:0,sRightStickY:0};
  cb([neutral]);assert.equal(source.poll().status,"steam");
  cb([{...neutral,sLeftStickX:NaN}]);assert.equal(source.poll().status,"browser");
  cb([{...neutral,ulButtons:0x80}]);assert.equal(source.poll().frames[0]?.buttons[0],false);
  pads=[];assert.equal(source.poll().frames.length,0);
  cb([neutral]);assert.equal(source.poll().status,"steam");
  source.reset();clock=2000;
  pads=[pad,{...pad,index:1}];
  cb([{}]);assert.equal(source.poll().status,"multiple");
  abort.abort();assert.equal(unregistered,1);
});

test("keyboard CEF window is preferred; silent subscription fails over without replay",()=>{
  let clock=0,localCb:(changes:unknown)=>void=()=>{},hostCb:(changes:unknown)=>void=()=>{},localClosed=0,hostClosed=0,hostOpened=0;
  const local={RegisterForControllerStateChanges(cb:(changes:unknown)=>void){localCb=cb;return {unregister(){localClosed++;}};}};
  const host={RegisterForControllerStateChanges(cb:(changes:unknown)=>void){hostOpened++;hostCb=cb;return {unregister(){hostClosed++;}};}};
  const win={performance:{now:()=>clock},navigator:{getGamepads:()=>[]},SteamClient:{Input:local}} as unknown as Window;
  const abort=new AbortController(),source=controllerSource(win,abort.signal,host);
  const neutral={unControllerIndex:0,ulButtons:0,sLeftStickX:0,sLeftStickY:0,sRightStickX:0,sRightStickY:0};
  assert.equal(hostOpened,0);assert.equal(source.poll().status,"waiting");
  clock=1201;assert.equal(source.poll().status,"waiting");
  assert.equal(localClosed,1);assert.equal(hostOpened,1);
  localCb([{...neutral,ulButtons:128}]);assert.equal(source.poll().frames.length,0);
  hostCb([neutral]);assert.equal(source.poll().status,"steam");
  assert.equal(source.poll().frames[0]?.buttons[0],false);
  abort.abort();assert.equal(hostClosed,1);
});
test("local subscription failure uses host; identical input objects register once",()=>{
  let opens=0,closes=0,cb:(changes:unknown)=>void=()=>{};
  const host={RegisterForControllerStateChanges(callback:(changes:unknown)=>void){opens++;cb=callback;return {unregister(){closes++;}};}};
  const win={performance:{now:()=>0},navigator:{getGamepads:()=>[]},SteamClient:{Input:{RegisterForControllerStateChanges(){throw Error("unavailable");}}}} as unknown as Window;
  const a=new AbortController(),source=controllerSource(win,a.signal,host);
  assert.equal(opens,1);cb([{unControllerIndex:0,ulButtons:0,sLeftStickX:0,sLeftStickY:0,sRightStickX:0,sRightStickY:0}]);assert.equal(source.poll().status,"steam");a.abort();
  (win as unknown as {SteamClient:{Input:unknown}}).SteamClient.Input=host;
  const b=new AbortController();controllerSource(win,b.signal,host);assert.equal(opens,2);b.abort();assert.equal(closes,2);
});

test("late controller API injection recovers without reopening keyboard",()=>{
  let clock=0,cb:(changes:unknown)=>void=()=>{},closed=0;
  const fake:{performance:{now:()=>number};navigator:{getGamepads:()=>unknown[]};SteamClient?:{Input:unknown}}={performance:{now:()=>clock},navigator:{getGamepads:()=>[]}};
  const a=new AbortController(),source=controllerSource(fake as unknown as Window,a.signal);
  assert.equal(source.poll().status,"missing");
  fake.SteamClient={Input:{RegisterForControllerStateChanges(callback:(changes:unknown)=>void){cb=callback;return {unregister(){closed++;}};}}};
  clock=3001;assert.equal(source.poll().status,"waiting");
  cb([{unControllerIndex:0,ulButtons:0,sLeftStickX:0,sLeftStickY:0,sRightStickX:0,sRightStickY:0}]);
  assert.equal(source.poll().status,"steam");a.abort();assert.equal(closed,1);
});
test("missing, nonstandard and failed registration are distinct",()=>{
  let pads:unknown[]=[];
  const win={performance:{now:()=>0},navigator:{getGamepads:()=>pads}} as unknown as Window;
  const a=new AbortController(),source=controllerSource(win,a.signal,{RegisterForControllerStateChanges(){throw Error("unavailable");}});
  assert.equal(source.poll().status,"registrationFailed");
  pads=[{connected:true,mapping:""}];assert.equal(source.poll().status,"unmapped");a.abort();
});

import {resolveSingleStickIntent,candidateMove,gridMove,canConfirmCandidate} from "../src/product/single-stick-core.ts";
import type {IntentContext,NavDirection} from "../src/product/single-stick-core.ts";
const one=(patch:Partial<IntentContext>={}):IntentContext=>({surface:"text",composing:false,english:false,busy:false,waiting:false,canContinueCode:false,spellFocused:false,...patch});
test("single-stick A accepts, B deletes in typing surfaces but returns in overlays",()=>{
  assert.equal(resolveSingleStickIntent("A",one({composing:true})),"confirm");
  assert.equal(resolveSingleStickIntent("A",one()),"none");
  for(const surface of ["digits","symbols","alphabet","refine"] as const){
    assert.equal(resolveSingleStickIntent("A",one({surface})),"confirm");
    assert.equal(resolveSingleStickIntent("B",one({surface})),"backspace");
    assert.equal(resolveSingleStickIntent("Y",one({surface})),"return");
  }
  for(const surface of ["expanded","menu"] as const){
    assert.equal(resolveSingleStickIntent("B",one({surface})),"return");
    assert.equal(resolveSingleStickIntent("RT",one({surface})),"none");
  }
});
test("single-stick refuses hidden send, language change and numeric panel during composition",()=>{
  for(const key of ["RT","X","Y"] as const)assert.equal(resolveSingleStickIntent(key,one({composing:true})),"none");
  assert.equal(resolveSingleStickIntent("Y",one({composing:true,english:true})),"refine");
  assert.equal(resolveSingleStickIntent("RB",one({composing:true})),"confirmSpace");
  assert.equal(resolveSingleStickIntent("RB",one({composing:true,spellFocused:true})),"none");
  assert.equal(resolveSingleStickIntent("RT",one()),"enter");
  assert.equal(resolveSingleStickIntent("RB",one()),"space");
});
test("single-stick busy only allows independent encoding; waiting supports retry or cancel",()=>{
  assert.equal(resolveSingleStickIntent("A",one({busy:true,composing:true})),"none");
  assert.equal(resolveSingleStickIntent("LT",one({busy:true,canContinueCode:true})),"code");
  assert.equal(resolveSingleStickIntent("LT",one({busy:true,canContinueCode:true,surface:"digits"})),"none");
  assert.equal(resolveSingleStickIntent("RT",one({waiting:true})),"none");
  assert.equal(resolveSingleStickIntent("A",one({waiting:true})),"retry");
});
test("candidate navigation reaches all engine-local ranks and page boundaries",()=>{
  let index=0;
  for(let i=1;i<16;i++){const step=candidateMove(index,16,0,false,1);assert.deepEqual(step,{index:i});index=step.index;}
  assert.deepEqual(candidateMove(15,16,0,false,1),{index:0,command:"next"});
  assert.deepEqual(candidateMove(0,3,1,true,-1),{index:0,command:"prev",tail:true});
  assert.deepEqual(candidateMove(2,3,1,true,1),{index:2});
  assert.deepEqual(candidateMove(0,0,0,true,1),{index:0});
});
test("all digits, letters and partial rows reachable by ordinary dpad navigation",()=>{
  for(const [count,cols] of [[10,3],[12,3],[26,10],[16,4],[1,4]]){
    const seen=new Set([0]),queue=[0];
    while(queue.length){const i=queue.shift()!;for(const dir of ["left","right","up","down"] as NavDirection[]){const n=gridMove(i,count,cols,dir);assert.ok(n>=0&&n<count);if(!seen.has(n)){seen.add(n);queue.push(n);}}}
    assert.equal(seen.size,count);
  }
});
test("stale candidate rank, page, label, generation or recipient cannot commit",()=>{
  const ticket={recipient:1,generation:3,page:0,index:1,label:"你好"};
  assert.equal(canConfirmCandidate(ticket,{...ticket}),true);
  for(const patch of [{recipient:2},{generation:4},{page:1},{index:2},{label:"您好"}])assert.equal(canConfirmCandidate(ticket,{...ticket,...patch}),false);
});

import {alphabetMove} from "../src/product/single-stick-core.ts";
test("QWERTY keeps the actual 10/9/7 row grouping and all letters reachable",()=>{
  assert.equal(alphabetMove(0,"down",false),10);
  assert.equal(alphabetMove(10,"down",false),19);
  assert.equal(alphabetMove(18,"down",false),25);
  assert.equal(alphabetMove(25,"right",true),26);
  for(const shift of [false,true]){
    const seen=new Set([0]),queue=[0];
    while(queue.length){const i=queue.shift()!;for(const dir of ["left","right","up","down"] as NavDirection[]){const next=alphabetMove(i,dir,shift);if(!seen.has(next)){seen.add(next);queue.push(next);}}}
    assert.equal(seen.size,shift?27:26);
  }
});
