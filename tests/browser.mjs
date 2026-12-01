import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compileModules } from "../scripts/build-offline.mjs";
import { chromium } from "playwright-core";

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("prototype/mock.html", root), "utf8");
const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
  .replace('import { loadSettings, saveSettings, defaults } from "/src/product/settings.js";', 'const {loadSettings,saveSettings,defaults}=window.__dfRequire("src/product/settings.ts");')
  .replace('import { createProbes } from "/src/adapters/steam/probes.js";', 'const {createProbes}=window.__dfRequire("src/adapters/steam/probes.ts");');
const { output } = compileModules({entry:false});
async function loadFixture(page, preserve = false) {
  const data = preserve ? await page.evaluate(() => ({...window.localStorage.data})) : {};
  await page.goto("about:blank");
  await page.setContent(html.replace(/<script type="module">[\s\S]*?<\/script>/, ""));
  await page.addScriptTag({content: `Object.defineProperty(window,'localStorage',{value:{data:${JSON.stringify(data)},getItem(k){return this.data[k]||null},setItem(k,v){this.data[k]=v}}});`});
  await page.addScriptTag({content: output});
  await page.addScriptTag({content: script});
}
const systemChrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const executablePath = process.env.CHROME_PATH ?? (existsSync(systemChrome) ? systemChrome : undefined);
let browser;
try {
  browser = await chromium.launch({ executablePath });
  console.log("Chromium", browser.version(), fileURLToPath(root));
  // Test the actual credential DOM bridge separately from Steam's mocked keyboard.
  {
    const page = await browser.newPage();
    await page.setContent('<input id="token" type="text"><input id="other" type="text">');
    await page.addScriptTag({content: output});
    await page.evaluate(() => {
      const {observeCredentialField,pasteCredentialField}=window.__dfRequire("src/product/credential-entry.ts");
      const field=document.querySelector("#token");
      window.credentialStates=[];
      window.disposeCredential=observeCredentialField(field,state=>window.credentialStates.push(state));
      window.pasteCredential=()=>pasteCredentialField(field,()=>true);
      window.SteamClient={Browser:{Paste(){document.activeElement.value="github_pat_"+"a".repeat(82);}}};
    });
    const token=page.locator("#token");
    const other=page.locator("#other");
    const fake="github_pat_"+"a".repeat(82);
    assert.equal(await page.evaluate(()=>window.pasteCredential()),"ready");
    assert.equal(await token.inputValue(),fake);
    await token.evaluate(el=>{el.value="";});
    await page.waitForFunction(()=>window.credentialStates.at(-1)==="empty");
    await token.focus();
    await token.evaluate((el,value)=>{
      const data=new DataTransfer();data.setData("text/plain",value);
      el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
    },fake);
    assert.equal(await token.inputValue(),fake);
    await token.evaluate(el=>{el.value="";});
    await other.focus();
    await other.evaluate((el,value)=>{
      const data=new DataTransfer();data.setData("text/plain",value);
      el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
    },fake);
    assert.equal(await token.inputValue(),"");
    await token.focus();
    await token.evaluate((el,value)=>el.dispatchEvent(new InputEvent("beforeinput",{inputType:"insertFromPaste",data:value,bubbles:true,cancelable:true})),fake);
    assert.equal(await token.inputValue(),fake);
    await page.evaluate(()=>window.disposeCredential());
    assert.equal(await token.inputValue(),"");
    await page.close();
    console.log("PASS credential native silent insertion / targeted paste / beforeinput / cleanup");
  }

  // English profile: works without Chinese runtime, full English controls, persistent language.
  {
    const page=await browser.newPage({viewport:{width:1280,height:800},hasTouch:true});
    await loadFixture(page);
    await page.evaluate(()=>{window.noIme=true;window.product({layout:"t9",locale:"en",interaction:"touch"});window.openKeyboard();});
    const view=page.getByLabel("DeckFloat keypad");
    await page.locator('.df-t9:not([aria-busy])').waitFor();
    assert.equal(await view.locator(".df-keys").getAttribute("data-english-layout"),"t9");
    for(const label of ["4 GHI","3 DEF"])await view.getByRole("button",{name:label,exact:true}).tap();
    await view.getByRole("button",{name:"Expand candidates"}).tap();
    await view.locator(".df-expanded").getByRole("button",{name:"hello",exact:true}).tap();
    await page.waitForFunction(()=>document.querySelector("#target").value==="hello");
    await view.getByRole("button",{name:"Switch English layout"}).tap();
    await view.getByRole("button",{name:"q",exact:true}).tap();
    await page.waitForFunction(()=>document.querySelector("#target").value==="helloq");
    await view.getByRole("button",{name:"Switch English layout"}).tap();
    assert.equal(await view.locator(".df-keys").getAttribute("data-english-layout"),"t9");
    assert.equal(await view.getByRole("button",{name:"1 分词"}).count(),0);
    assert.ok(!/[\u4e00-\u9fff]/.test(await view.innerText()));
    await page.evaluate(()=>{window.noIme=false;window.product({locale:"zh-CN"});window.openKeyboard();});
    await page.getByLabel("DeckFloat 九键").waitFor();
    await page.locator('.df-t9:not([aria-busy])').waitFor();
    assert.equal(await page.locator(".df-keys").getAttribute("data-language"),"中");
    await page.close();
    console.log("PASS English profile: no Rime, T9/QWERTY switch, localized keyboard");
  }
  {
    const page=await browser.newPage({viewport:{width:1280,height:800}});
    await loadFixture(page);
    await page.evaluate(()=>{
      window.noIme=true;
      window.pad={index:0,id:"test",connected:true,mapping:"standard",axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
      Object.defineProperty(navigator,"getGamepads",{configurable:true,value:()=>[window.pad]});
      window.product({layout:"t9",locale:"en",interaction:"controller"});window.openKeyboard();
    });
    const view=page.getByLabel("DeckFloat keypad");
    await view.getByText("Controller ready",{exact:true}).waitFor();
    const press=async(index,axes=[0,0,0,0])=>page.evaluate(async({index,axes})=>{window.pad.axes=axes;window.pad.buttons[index]={pressed:true,value:1};await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));window.pad.buttons[index]={pressed:false,value:0};await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));},{index,axes});
    await press(6,[-1,0,0,0]);await press(6,[1,-1,0,0]);
    await view.getByText("hello",{exact:true}).waitFor();
    await press(7);await page.waitForFunction(()=>document.querySelector("#target").value==="he");
    await view.getByText("Controller ready",{exact:true}).waitFor();
    await press(15);
    await press(7,[0,0,-1,0]);await page.waitForFunction(()=>document.querySelector("#target").value==="hej");
    await view.getByText("Controller ready",{exact:true}).waitFor();
    await press(6,[-1,0,0,0]);assert.equal(await view.getByText("English candidates",{exact:true}).count(),0);
    assert.ok(!/[\u4e00-\u9fff]/.test(await view.innerText()));
    await page.close();
    console.log("PASS English controller profile: no Rime, English-only UI and T9/ABC");
  }
  // A native batch must not replay input after the receiving session changes.
  {
    const page=await browser.newPage({viewport:{width:1280,height:800}});
    await loadFixture(page);
    await page.evaluate(()=>{
      const {mountController}=window.__dfRequire("src/product/controller-view.ts");
      Object.defineProperty(navigator,"getGamepads",{configurable:true,value:()=>[]});
      window.sessionCommits=[];
      window.sessionAbort=new AbortController();
      let view;
      const source={RegisterForControllerStateChanges(cb){window.sessionPad=cb;return {unregister(){}};}};
      view=mountController(document,window.sessionAbort.signal,value=>{
        window.sessionCommits.push(value);
        if(window.sessionCommits.length===1)view.resetLocal();
      },()=>true,()=>{},undefined,"en",source);
      document.body.append(view.element);
    });
    const send=async(masks)=>page.evaluate(async masks=>{
      window.sessionPad(masks.map(mask=>({unControllerIndex:0,ulButtons:mask,sLeftStickX:0,sLeftStickY:0,sRightStickX:0,sRightStickY:0})));
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    },masks);
    await send([0,1,0,1,0]);
    assert.equal(await page.evaluate(()=>window.sessionCommits.length),1);
    await send([0,1,0]);
    assert.equal(await page.evaluate(()=>window.sessionCommits.length),2);
    await page.evaluate(()=>window.sessionAbort.abort());
    await page.close();
    console.log("PASS native batch isolation after receiving-session reset");
  }
  // Steam native input integration: browser gamepad unavailable, native state callback supplies both sticks and buttons.
  {
    const page=await browser.newPage({viewport:{width:1280,height:800}});
    await loadFixture(page);
    await page.evaluate(()=>{
      Object.defineProperty(navigator,"getGamepads",{configurable:true,value:()=>[]});
      window.nativePadCallback=undefined;window.nativePadUnregistered=0;
      window.SteamClient.Input.RegisterForControllerStateChanges=cb=>{window.nativePadCallback=cb;return {unregister(){window.nativePadUnregistered++;window.nativePadCallback=undefined;}};};
      window.product({layout:"t9",interaction:"controller"});window.openKeyboard();
    });
    const view=page.getByLabel("DeckFloat 九键");
    await page.waitForFunction(()=>typeof window.nativePadCallback==="function");
    await page.locator('.df-t9:not([aria-busy])').waitFor();
    async function state(mask=0,axes=[0,0,0,0]){
      await page.evaluate(async({mask,axes})=>{window.nativePadCallback([{unControllerIndex:0,ulButtons:mask,sLeftStickX:axes[0],sLeftStickY:axes[1],sRightStickX:axes[2],sRightStickY:axes[3]}]);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));},{mask,axes});
    }
    await state();await view.getByText("Steam 手柄已就绪",{exact:true}).waitFor();
    await state(2,[32767,0,0,0]);await state();
    await view.getByText("你",{exact:true}).waitFor();
    await state(1);await state();
    await page.waitForFunction(()=>document.querySelector("#target").value==="你");
    await state(1,[0,0,32767,0]);await state();
    await page.waitForFunction(()=>document.querySelector("#target").value==="你/");
    await state(0x40);await page.locator(".df-keys").waitFor();
    assert.equal(await page.evaluate(()=>window.nativePadUnregistered),1);
    await page.close();
    console.log("PASS native Steam state input without browser Gamepad API");
  }
  // Controller integration: real panel coordinator, simulated Gamepad API and Rime fixture.
  {
    const page=await browser.newPage({viewport:{width:1280,height:800}});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await loadFixture(page);
    await page.evaluate(()=>{
      window.pad={index:0,connected:true,mapping:"standard",axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
      Object.defineProperty(navigator,"getGamepads",{configurable:true,value:()=>[window.pad]});
      window.product({layout:"t9",interaction:"controller"});window.openKeyboard();
    });
    const view=page.locator(".df-t9").filter({hasText:"返回触屏九键（X）"});
    await view.getByText("手柄已就绪",{exact:true}).waitFor();
    const leftGrid=view.locator('[data-controller-side="left"]'),rightGrid=view.locator('[data-controller-side="right"]');
    assert.equal(await leftGrid.locator('[data-df-selected="true"]').count(),1);
    assert.equal(await rightGrid.locator('[data-df-selected="true"]').count(),1);
    assert.equal(await leftGrid.locator('[data-df-primary="true"]').count(),1);
    assert.equal(await view.locator('[data-df-controller-help] > span').count(),8);
    async function press(index,axes=[0,0,0,0]){
      await page.evaluate(async ({index,axes})=>{window.pad.axes=axes;window.pad.buttons[index]={pressed:true,value:1};await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));window.pad.buttons[index]={pressed:false,value:0};await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));},{index,axes});
    }
    await press(6,[1,0,0,0]);
    await page.waitForFunction(()=>window.imeCommands.some(([,cmd])=>cmd==="6"));
    await view.getByText("你",{exact:true}).waitFor();
    await press(7);
    await page.waitForFunction(()=>window.calls.some(([v])=>v==="你"));
    assert.equal(await page.locator("#target").inputValue(),"你");
    await page.evaluate(()=>{window.denseFixture=true;});
    await press(6,[1,0,0,0]);
    await view.getByText("腻",{exact:true}).waitFor();
    await press(13);
    await view.getByText("睨",{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.imeCommands.filter(([,cmd])=>cmd==="next").length),0);
    await press(7,[0,0,-1,1]);
    await page.waitForFunction(()=>window.imeCommands.some(([,cmd])=>cmd==="select 15"));
    await page.waitForFunction(()=>window.calls.some(([v])=>v==="睨"));
    assert.equal(await page.locator("#target").inputValue(),"你睨");
    // Burst: delay first code RPC, press two more LT strokes, reject a stale RT.
    await page.evaluate(()=>{window.denseFixture=false;window.deferDigit=true;window.imeCommands=[];});
    await press(6,[1,0,0,0]);
    await page.waitForFunction(()=>typeof window.resumeDigit==="function");
    await press(6,[-1,0,0,0]);await press(6,[-1,0,0,0]);await press(7);
    await page.evaluate(()=>{window.deferDigit=false;window.resumeDigit();});
    await page.waitForFunction(()=>window.imeCommands.length===3);
    assert.deepEqual(await page.evaluate(()=>window.imeCommands.map(([,cmd])=>cmd)),["6","4","4"]);
    await view.getByText("手柄已就绪",{exact:true}).waitFor();
    await press(14);
    await view.getByText("ni",{exact:true}).waitFor();
    await press(7);
    await page.waitForFunction(()=>window.imeCommands.some(([,cmd])=>cmd.startsWith("spell ")));
    await view.getByText("手柄已就绪",{exact:true}).waitFor();
    // Chinese idle: direct slash, without entering a symbol mode.
    await press(7,[0,0,1,0]);await page.waitForFunction(()=>window.calls.some(([v])=>v==="/"));
    await view.getByText("手柄已就绪",{exact:true}).waitFor();
    await press(15); // English short
    await press(7,[0,0,-1,0]);await page.waitForFunction(()=>window.calls.some(([v])=>v==="j"));
    await view.getByText("手柄已就绪",{exact:true}).waitFor();
    async function axes(value){await page.evaluate(async axes=>{window.pad.axes=axes;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));},value);}
    await axes([0,0,0,0]);
    await axes([-1,1,0,0]);
    await axes([-1,1,1,0]);
    await axes([0,0,1,0]); // left release must not replace captured R
    await press(7,[0,0,1,0]);await page.waitForFunction(()=>window.calls.some(([v])=>v==="r"));
    await axes([0,0,0,0]);
    await view.getByText("手柄已就绪",{exact:true}).waitFor();
    await press(6,[-1,0,0,0]);await press(6,[1,-1,0,0]);
    await view.getByText("he",{exact:true}).waitFor();
    await view.getByText("hello",{exact:true}).waitFor();
    await view.getByText("help",{exact:true}).waitFor();
    await press(10);await view.locator('[data-controller-side="right"]').getByText("j",{exact:true}).waitFor();
    assert.match(await view.locator("[data-df-candidate-preview]").textContent(),/首选 · he/);
    assert.equal(await rightGrid.locator('[data-df-available="true"]').count(),3);
    assert.equal(await rightGrid.locator('[data-df-selected="true"]').count(),0);
    await press(10);await view.getByText("he",{exact:true}).waitFor();
    await press(0);await view.getByText("手柄已就绪",{exact:true}).waitFor();
    await page.waitForFunction(()=>window.calls.some(([v])=>v==="he"));
    // A 420 ms D-pad right hold enters numeric overlay; 0 is right center.
    async function longMode(){
      await page.evaluate(async()=>{window.pad.axes=[0,0,0,0];window.pad.buttons[15]={pressed:true,value:1};await new Promise(r=>setTimeout(r,460));window.pad.buttons[15]={pressed:false,value:0};await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
    }
    await longMode();await view.locator('[data-controller-side="right"]').getByText("0",{exact:true}).waitFor();
    await press(6);await view.getByText("手柄已就绪",{exact:true}).waitFor();
    await press(7);await page.waitForFunction(()=>window.calls.some(([v])=>v==="0"));
    await view.getByText("手柄已就绪",{exact:true}).waitFor();
    // Numeric independent hands: holding right on "." must survive a left digit.
    await axes([0,0,1,0]);
    const numericStart=await page.locator("#target").inputValue();
    await press(6,[0,0,1,0]);
    await view.getByText("手柄已就绪",{exact:true}).waitFor();
    await press(7,[0,0,1,0]);
    await page.waitForFunction(start=>document.querySelector("#target").value===start+"5.",numericStart,{timeout:3000});
    // Keep right deflected for repeat; left hand may enter another digit.
    await press(7,[0,0,1,0]);await press(6,[1,0,1,0]);await press(7,[1,0,1,0]);
    await page.waitForFunction(start=>document.querySelector("#target").value===start+"5..6.",numericStart,{timeout:3000});
    await axes([0,0,0,0]);
    await view.getByText("手柄已就绪",{exact:true}).waitFor();
    await press(13);
    const symbolCells=view.locator('[data-controller-side="right"] > div');
    const alternatePage=await symbolCells.allTextContents();
    assert.equal(alternatePage[4],"0");
    await press(6,[0,-1,0,0]);await view.getByText("手柄已就绪",{exact:true}).waitFor();
    assert.deepEqual(await symbolCells.allTextContents(),alternatePage);
    await press(7);await view.getByText("手柄已就绪",{exact:true}).waitFor();
    await longMode();await view.locator('[data-controller-side="left"]').getByText("JKL",{exact:true}).waitFor();
    // Mixed English sequence 46m3, where the exact m is constrained but not submitted.
    await press(6,[-1,0,0,0]);await press(6,[1,0,0,0]);
    await axes([0,0,0,0]);await axes([1,0,0,0]);await press(7,[1,0,-1,0]);
    await axes([0,0,0,0]);await press(6,[1,-1,0,0]);
    await view.getByText("home",{exact:true}).waitFor();
    assert.equal(await view.getByText("good",{exact:true}).count(),0);
    await press(7);await page.waitForFunction(()=>window.calls.some(([v])=>v==="home"));
    await view.getByText("手柄已就绪",{exact:true}).waitFor();
    await press(15); // back to Chinese
    await page.evaluate(()=>{window.imeCommands=[];window.deferDigit=true;window.resumeDigit=undefined;});
    await press(6,[1,0,0,0]);
    await page.waitForFunction(()=>typeof window.resumeDigit==="function");
    await press(6,[-1,0,0,0]);
    await page.locator("#another").focus();
    await page.evaluate(()=>{window.deferDigit=false;window.resumeDigit();});
    await view.getByText("请松开按键并让摇杆回中",{exact:true}).waitFor();
    await axes([0,0,0,0]);
    await view.getByText("手柄已就绪",{exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.imeCommands.map(([,cmd])=>cmd)),["6"]);
    assert.equal(await page.locator("#another").inputValue(),"");
    await press(2);
    await page.locator(".df-keys").waitFor();
    assert.equal(await view.count(),0);
    await page.evaluate(()=>window.product({layout:"native",interaction:"touch"}));
    await page.locator("[data-df-native]").waitFor();
    await page.evaluate(()=>window.probes.stop());
    assert.deepEqual(errors,[]);
    await page.close();
    console.log("PASS controller mode: axis + LT / RT / text target / touch and native switching");
  }
  for (const [width, height] of [[1920, 1080], [1600, 900], [1280, 800]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
    const exceptions = [];
    page.on("pageerror", error => exceptions.push(error.message));
    await loadFixture(page);
    await page.waitForFunction(() => window.probes);
    const panel = page.getByRole("grid");
    const move = page.getByRole("button", { name: "移动面板" });
    const resize = page.getByRole("button", { name: "缩放面板" });
    const prepare = page.getByRole("button", { name: "准备 Unicode" });
    const commit = page.getByRole("button", { name: "填入固定样本" });
    const target = page.locator("#target");
    await page.evaluate(() => window.openKeyboard());
    assert.equal(await move.count(), 0);
    await page.evaluate(() => window.probes.configure({ geometry: true, routing: true, unicode: true }));
    await move.waitFor();
    const start = await panel.boundingBox();
    assert.ok(start.width < width && start.y > 0);
    const cdp = await page.context().newCDPSession(page);
    const drag = async (handle, end, cancel = false, extra = false) => {
      const r = await handle.boundingBox();
      let x = Math.round(r.x + r.width / 2);
      let y = Math.round(r.y + r.height / 2);
      const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      await send("touchStart", [{ x, y, id: 1 }]);
      if (extra) await send("touchStart", [{ x, y, id: 1 }, { x: 20, y: 20, id: 2 }]);
      x = Math.max(0, Math.min(width - 1, end.x));
      y = Math.max(0, Math.min(height - 1, end.y));
      await send("touchMove", extra ? [{ x, y, id: 1 }, { x: 25, y: 19, id: 2 }] : [{ x, y, id: 1 }]);
      await send(cancel ? "touchCancel" : "touchEnd", []);
    };
    await drag(move, { x: 0, y: 0 }, true, true);
    const corner = await panel.boundingBox();
    assert.ok(corner.x <= 2 && corner.y <= 2, JSON.stringify(corner));
    await drag(resize, { x: Math.round(corner.width * 0.8), y: Math.round(corner.height * 0.75) });
    const compact = await panel.boundingBox();
    assert.ok(compact.width < corner.width);
    await drag(move, { x: width - 1, y: height - 1 });
    const shifted = await panel.boundingBox();
    assert.ok(Math.abs(shifted.x + shifted.width - width) < 2 && Math.abs(shifted.y + shifted.height - height) < 2);
    assert.equal(await page.evaluate(() => window.nativeTouches), 0);
    assert.equal(await target.evaluate(el => el.ownerDocument.activeElement === el), true);
    await panel.locator('[data-key="t"]').tap();
    await page.locator("#outside").tap();
    assert.equal(await page.evaluate(() => window.keys), 1);
    assert.equal(await page.evaluate(() => window.outside), 1);
    assert.match(await page.evaluate(() => window.probes.getReport().routing), /区域外 [1-9].*命中差异 0/);
    await target.focus();
    await prepare.evaluate(button => button.click());
    assert.equal(await commit.count(), 0);
    await prepare.tap();
    await page.locator("#another").focus();
    assert.equal(await commit.count(), 0);
    await page.locator("#secret").focus();
    await prepare.tap();
    assert.equal(await commit.count(), 0);
    await target.focus();
    await prepare.tap();
    await page.evaluate(() => window.event("focus"));
    assert.equal(await commit.count(), 0);
    await prepare.tap();
    await commit.tap();
    assert.equal(await target.inputValue(), "tDeckFloat 中文验证 123，OK");
    assert.deepEqual(await page.evaluate(() => window.calls), [["DeckFloat 中文验证 123，OK", false]]);
    await page.evaluate(() => window.probes.configure({ geometry: false, routing: true, unicode: true }));
    await move.waitFor({ state: "detached" });
    await page.waitForFunction(() => window.probes.getReport().unicode.includes("已使用"));
    assert.equal(await prepare.count(), 0);
    assert.equal((await panel.boundingBox()).width, width);
    await page.evaluate(() => {
      window.closeKeyboard();
      window.owner.VirtualKeyboardManager.HandleVirtualKeyDown = undefined;
      window.openKeyboard("layer");
    });
    await page.waitForFunction(() => window.probes.getReport().unicode.includes("不可用"));
    await page.mouse.click(8, 8);
    assert.match(await page.evaluate(() => window.probes.getReport().routing), /区域外 1/);
    assert.equal(await page.evaluate(() => window.outside), 1);
    await page.evaluate(() => {
      window.closeKeyboard();
      window.openKeyboard("unknown");
    });
    await page.waitForFunction(() => window.probes.getReport().session.includes("未匹配"));
    await page.evaluate(() => {
      window.probes.configure({ geometry: true, routing: true, unicode: false });
      window.closeKeyboard();
      window.openKeyboard("transformed");
    });
    await page.waitForFunction(() => window.probes.getReport().geometry.includes("已恢复"));
    assert.equal(await move.count(), 0);
    await page.evaluate(() => window.closeKeyboard());
    for (let i = 0; i < 50; i++) {
      await page.evaluate(() => window.openKeyboard());
      await move.waitFor();
      await page.evaluate(() => window.closeKeyboard({ retain: true }));
      await move.waitFor({ state: "detached" });
      assert.equal(await page.evaluate(() => window.registrations()), 5);
    }
    await page.evaluate(() => {
      window.owner.VirtualKeyboardManager.HandleVirtualKeyDown = (value, shift) => {
        window.calls.push([value, shift]);
        throw new Error("the native bridge failed");
      };
      window.probes.configure({ geometry: false, routing: false, unicode: true });
      window.openKeyboard();
      document.activeElement.blur();
    });
    await prepare.waitFor();
    await page.evaluate(() => { window.owner.MainRunningAppID = 0; });
    await prepare.tap();
    assert.equal(await commit.count(), 0);
    await page.evaluate(() => {
      window.owner.MainRunningAppID = 7;
      window.owner.History.location.pathname = "/gameapiosk";
    });
    await prepare.tap();
    assert.equal(await commit.count(), 0);
    await page.evaluate(() => { window.owner.History.location.pathname = "/keyboard"; });
    await prepare.tap();
    await commit.tap();
    assert.match(await page.evaluate(() => window.probes.getReport().unicode), /调用失败/);
    assert.equal(await prepare.count(), 0);
    assert.equal(await page.evaluate(() => window.calls.length), 2);
    assert.equal(await target.inputValue(), "tDeckFloat 中文验证 123，OK");
    await page.evaluate(() => {
      window.probes.configure({ logging: true });
      window.openKeyboard("positioner");
    });
    await page.waitForFunction(() => window.probes.getDiagnostics().steamBuild === 1794536281);
    await page.evaluate(() => {
      window.probes.configure({ logging: true, geometry: true });
      window.openKeyboard("transformed");
    });
    await page.waitForFunction(() => window.probes.getReport().geometry.includes("已恢复"));
    await page.evaluate(() => {
      window.probes.configure({ logging: true });
      window.openKeyboard("positioner");
    });
    await page.waitForFunction(() => document.querySelector(".stage"));
    const stage = page.locator(".stage");
    assert.equal((await stage.boundingBox()).height, height - 260);
    await page.evaluate(() => window.probes.configure({ logging: true, presentation: true, geometry: true }));
    await move.waitFor();
    assert.equal((await stage.boundingBox()).height, height);
    assert.equal(await page.locator(".native-glass").evaluate(el => getComputedStyle(el).opacity), "0");
    await page.evaluate(() => window.event("suspend"));
    assert.equal(await move.count(), 0);
    assert.equal((await stage.boundingBox()).height, height - 260);
    await page.evaluate(() => window.event("resume"));
    await move.waitFor();
    await page.evaluate(() => window.switchWindow());
    await move.waitFor({ state: "detached" });
    await page.evaluate(() => {
      window.SteamUIStore.ActiveWindowInstance = window.owner;
      window.event("focus");
    });
    await move.waitFor();
    const sessionBeforeRemount = await page.evaluate(() => window.probes.getReport().session);
    await page.evaluate(() => window.openKeyboard("positioner"));
    await page.waitForFunction(previous => window.probes.getReport().session !== previous, sessionBeforeRemount);
    await move.waitFor();
    await page.evaluate(() => {
      document.dispatchEvent(new Event("freeze"));
      window.event("focus");
    });
    await move.waitFor({ state: "detached" });
    await page.evaluate(() => document.dispatchEvent(new Event("resume")));
    await move.waitFor();
    await target.fill("sensitive fixture text");
    await page.locator("#secret").fill("private fixture password");
    await page.mouse.click(5, 5);
    const diag = await page.evaluate(() => window.probes.getDiagnostics());
    const events = new Set(diag.rows.map(row => row[2]));
    for (const code of [1, 2, 4, 5, 6, 7, 8, 9, 11, 13, 14, 15, 16]) assert.ok(events.has(code), "missing event " + code);
    assert.equal(diag.rows.some(row => row.some(value => !Number.isInteger(value))), false);
    assert.ok(!/sensitive|private|中文验证/.test(JSON.stringify(diag)));
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false })));
    assert.equal(await page.locator("[data-deckfloat-positioner]").count(), 0);
    assert.equal((await stage.boundingBox()).height, height - 260);
    await page.evaluate(() => window.probes.stop());
    assert.equal(await page.evaluate(() => window.registrations()), 0);
    assert.equal(await page.locator("[data-deckfloat-m0]").count(), 0);
    assert.deepEqual(exceptions, []);
    if (width === 1280) {
      await loadFixture(page, true);
      await page.waitForFunction(() => window.product);
      await page.evaluate(() => { window.product({ layout: "native" }, true); window.openKeyboard(); });
      const edge = name => page.locator('[data-df-edge="' + name + '"]');
      const nativeStart = await panel.boundingBox();
      const moveGrip = await edge("move").boundingBox();
      await drag(edge("move"), { x: moveGrip.x + 24 - 150, y: moveGrip.y + 22 - 120 });
      const movedProduct = await panel.boundingBox();
      assert.ok(movedProduct.x < nativeStart.x - 80 && movedProduct.y < nativeStart.y - 80);
      const widthGrip = await edge("width").boundingBox();
      await drag(edge("width"), { x: widthGrip.x + widthGrip.width / 2 - 85, y: widthGrip.y + 22 });
      const narrowed = await panel.boundingBox();
      assert.ok(narrowed.width < movedProduct.width - 50);
      assert.ok(Math.abs(narrowed.height - movedProduct.height) < 1);
      const heightGrip = await edge("height").boundingBox();
      await drag(edge("height"), { x: heightGrip.x + heightGrip.width / 2, y: heightGrip.y + 22 - 40 });
      const reshaped = await panel.boundingBox();
      assert.ok(reshaped.height < narrowed.height - 20 && Math.abs(reshaped.width - narrowed.width) < 1);
      await page.evaluate(() => window.closeKeyboard());
      await page.evaluate(() => window.openKeyboard());
      await page.locator("[data-df-native]").waitFor();
      assert.deepEqual(await panel.boundingBox(), reshaped);
      await loadFixture(page, true);
      await page.waitForFunction(() => window.product);
      await page.evaluate(() => { window.product({}, true); window.openKeyboard(); });
      await page.locator("[data-df-native]").waitFor();
      assert.deepEqual(await panel.boundingBox(), reshaped);
      await page.evaluate(() => window.resetProduct());
      await page.waitForFunction(() => window.getProductSettings().native.width === 880);
      await page.evaluate(() => { window.productLogging = true; window.product({ layout: "t9" }); });
      const custom = page.getByLabel("DeckFloat 九键");
      await page.locator('.df-t9:not([aria-busy])').waitFor();
      assert.equal(await page.locator("[data-df-owned-hidden]").count(), 1);
      // Mode switching must not discard composition. In RC.3 the rail switches
      // to spelling choices; confirm a word first, then enter punctuation.
      await custom.getByRole("button", { name: "6 MNO" }).tap();
      await page.waitForFunction(() => document.querySelector(".df-composing")?.textContent === "64");
      await custom.getByRole("button", { name: "EN", exact: true }).tap();
      assert.equal(await custom.locator('.df-keys').getAttribute('data-language'), '中');
      assert.match(await custom.locator('.df-composing').textContent(), /先选词/);
      const literalBefore = await page.evaluate(() => window.calls.length);
      await custom.getByRole("button", { name: "你", exact: true }).tap();
      await page.waitForFunction(() => document.querySelector("#target").value === "你");
      await custom.getByRole("button", { name: "，", exact: true }).tap();
      await page.waitForFunction(() => document.querySelector("#target").value === "你，");
      assert.deepEqual(await page.evaluate(n => window.calls.slice(n), literalBefore), [["你", false], ["，", false]]);
      await target.evaluate(el => { el.value = ""; });
      for (const symbol of ["2 ABC", "6 MNO"]) await custom.getByRole("button", { name: symbol }).tap();
      await custom.getByRole("button", { name: "你", exact: true }).tap();
      await page.waitForFunction(() => document.querySelector("#target").value === "你");
      await custom.getByRole("button", { name: "EN", exact: true }).tap();
      assert.equal(await custom.locator(".df-keys").getAttribute("data-english-layout"),"qwerty");
      await custom.getByRole("button", { name: "q", exact: true }).tap();
      await page.waitForFunction(() => document.querySelector("#target").value === "你q");
      await custom.getByRole("button", { name: "123", exact: true }).tap();
      await custom.getByRole("button", { name: "2", exact: true }).tap();
      await page.waitForFunction(() => document.querySelector("#target").value === "你q2");
      assert.equal(await custom.getByRole("button", { name: "，", exact: true }).count(), 0);
      assert.equal(await custom.getByRole("button", { name: ",", exact: true }).count(), 1);
      await custom.getByRole("button", { name: "符", exact: true }).tap();
      assert.equal(await custom.getByRole("button", { name: "英文符号", exact: true }).getAttribute("aria-pressed"), "true");
      await custom.getByRole("button", { name: "中文符号", exact: true }).tap();
      await custom.getByRole("button", { name: "，", exact: true }).tap();
      await page.waitForFunction(() => document.querySelector("#target").value === "你q2，");
      await custom.getByRole("button", { name: "符", exact: true }).tap();
      assert.equal(await custom.locator(".df-keys").getAttribute("data-language"), "EN");
      await custom.getByRole("button", { name: "EN", exact: true }).tap();
      assert.equal(await custom.locator(".df-keys").getAttribute("data-language"), "中");
      await custom.getByRole("button", { name: "6 MNO" }).tap();
      await page.evaluate(() => { window.deferIme = true; });
      await custom.getByRole("button", { name: "你", exact: true }).tap();
      await page.waitForFunction(() => window.resumeIme);
      await page.locator("#another").focus();
      await page.evaluate(() => window.resumeIme());
      await page.waitForFunction(() => !document.querySelector(".df-candidates")?.textContent.includes("你"));
      assert.equal(await page.locator("#another").inputValue(), "");
      assert.equal(await target.inputValue(), "你q2，");
      await custom.getByRole("button", { name: "确认待提交文字", exact: true }).tap();
      await page.waitForFunction(()=>document.querySelector("#another").value==="你");
      await custom.getByRole("button", { name: "键盘工具", exact: true }).tap();
      await custom.getByRole("button", { name: "原生键盘", exact: true }).tap();
      await custom.waitFor({ state: "detached" });
      await page.locator("[data-df-native]").waitFor();
      await page.evaluate(() => { window.noIme = true; window.product({ layout: "t9" }); });
      await page.waitForFunction(() => window.probes.getReport().product.includes("保留原生"));
      assert.equal(await page.locator("[data-df-owned-hidden]").count(), 0);
      assert.ok(await page.evaluate(() => window.closedTokens.length > 0));
      await page.evaluate(() => {
        window.noIme = false;
        window.owner.MainRunningAppID = 23;
        window.owner.History.location.pathname = "/keyboard";
        window.owner.VirtualKeyboardManager.m_currentVirtualKeyboardRef = {};
        window.owner.VirtualKeyboardManager.m_ActiveElementProps = {};
        document.activeElement.blur();
        window.product({ layout: "t9" });
      });
      await page.locator('.df-t9:not([aria-busy])').waitFor();
      const before = await page.evaluate(() => window.calls.length);
      await custom.getByRole("button", { name: "123", exact: true }).tap();
      await custom.getByRole("button", { name: "3", exact: true }).tap();
      await page.waitForFunction(n => window.calls.length === n + 1, before);
      assert.deepEqual(await page.evaluate(() => window.calls.at(-1)), ["3", false]);
      await page.locator("#secret").focus();
      await custom.getByRole("button", { name: "6", exact: true }).tap();
      assert.equal(await custom.count(), 1);
      assert.equal(await page.evaluate(() => window.calls.length), before + 1);
      assert.equal(await page.locator("#secret").inputValue(), "");

      await page.evaluate(() => { window.deferOpen = true; window.product({ layout: "t9" }); window.openKeyboard(); });
      await page.waitForFunction(() => window.ongoingStart);
      const openingOwner = await page.evaluate(() => window.ongoingStart.owner);
      await page.evaluate(() => window.closeKeyboard());
      await page.waitForFunction(owner => window.cancelledStarts.includes(owner), openingOwner);
      await page.evaluate(() => {
        window.ongoingStart.resolve();
        window.ongoingStart = undefined;
        window.deferOpen = false;
        window.product({ layout: "t9" });
        window.openKeyboard();
      });
      await page.locator('.df-t9:not([aria-busy])').waitFor();
      const nav = page.locator('[id="virtual keyboard"]');
      await nav.evaluate(node => {
        node.dispatchEvent(new CustomEvent("vgp_onbuttondown", { bubbles: true, detail: { button: 19 } }));
        node.dispatchEvent(new CustomEvent("vgp_onbuttonup", { bubbles: true, detail: { button: 19 } }));
      });
      assert.equal(await custom.count(), 1);
      const keyGrid = custom.locator(".df-keys");
      const tap = name => keyGrid.getByRole("button", { name, exact: true }).tap();
      // A slash is reachable from idle Chinese without a mode switch.
      const oldValue=await target.inputValue();
      await custom.getByRole("button",{name:"/",exact:true}).tap();
      await page.waitForFunction(expected=>document.querySelector("#target").value===expected,oldValue+"/");
      await custom.getByRole("button",{name:"粘贴",exact:true}).tap();
      await page.waitForFunction(expected=>document.querySelector("#target").value===expected,oldValue+"/fixture clipboard");
      assert.equal(await page.evaluate(()=>window.pasteCount),1);
      const protectedValue = await page.locator("#secret").inputValue();
      const protectedCommands = await page.evaluate(() => window.imeCommands.length);
      await page.locator("#secret").focus();
      await custom.getByRole("button",{name:"粘贴",exact:true}).tap();
      assert.equal(await page.evaluate(()=>window.pasteCount),1);
      assert.equal(await page.locator("#secret").inputValue(), protectedValue);
      assert.equal(await page.evaluate(() => window.imeCommands.length), protectedCommands);
      await target.focus();
      const resumedValue = await target.inputValue();
      // The rejected password target invalidates the previous composition.
      // The first valid key must clear the old engine context before entering a new digit.
      await tap("1 分词");
      await page.locator('.df-t9:not([aria-busy])').waitFor();
      assert.deepEqual(await page.evaluate(n => window.imeCommands.slice(n).map(([, command]) => command), protectedCommands),
        ["clear", "1"]);
      assert.equal(await target.inputValue(), resumedValue);
      const commandsBefore = await page.evaluate(() => window.imeCommands.length);
      for (const key of ["2 ABC", "3 DEF", "4 GHI", "5 JKL", "6 MNO", "7 PQRS", "8 TUV", "9 WXYZ", "重输"]) {
        await tap(key);
      }
      await page.locator('.df-t9:not([aria-busy])').waitFor();
      assert.deepEqual(await page.evaluate(n => window.imeCommands.slice(n).map(([, command]) => command), commandsBefore),
        [..."23456789", "clear"]);
      for (const [mode, text] of [
        ["123", "0123456789.-+，。/\\"],
        ["符", "，。？！：；、@#（）《》—"],
        ["EN", "abcdefghijklmnopqrstuvwxyz"],
      ]) {
        await custom.getByRole("button", { name: mode, exact: true }).tap();
        const value = await target.inputValue();
        for (const character of text) await tap(character);
        await page.waitForFunction(expected => document.querySelector("#target").value === expected, value + text);
        if (mode === "符") {
          for (const [category,marks] of [["英文符号",".,?!:;'\"/\\@#-()&"],["更多符号","$%*[]{}<>_=+|~`^"]]) {
            await custom.getByRole("button", {name:category,exact:true}).tap();
            const previous=await target.inputValue();
            for (const char of marks) await tap(char);
            await page.waitForFunction(expected=>document.querySelector("#target").value===expected,previous+marks);
          }
        }
      }
      await custom.getByRole("button", { name: "英文大写" }).tap();
      assert.equal(await custom.getByRole("button", { name: "英文大写" }).getAttribute("aria-pressed"), "true");
      await tap("A");
      await custom.getByRole("button", { name: "123", exact: true }).tap();
      await custom.getByRole("button", { name: "EN", exact: true }).tap();
      await tap("B");
      await custom.getByRole("button", { name: "英文大写" }).tap();
      await tap("c");
      assert.match(await target.inputValue(), /ABc$/);
      // Return to the previous language, not always Chinese. English symbol
      // pages use half-width punctuation by default. Check full launch text.
      await custom.getByRole("button",{name:"符",exact:true}).tap();
      assert.equal(await custom.getByRole("button",{name:"英文符号",exact:true}).getAttribute("aria-pressed"),"true");
      await custom.getByRole("button",{name:"更多符号",exact:true}).tap();
      await tap("%");
      await custom.getByRole("button",{name:"符",exact:true}).tap();
      assert.equal(await keyGrid.getAttribute("data-language"),"EN");
      const commandStart=await target.inputValue();
      await custom.getByRole("button",{name:"英文大写"}).tap();
      for(const ch of "PROTON_LOG"){
        if(ch==="_"){
          await custom.getByRole("button",{name:"符",exact:true}).tap();
          await custom.getByRole("button",{name:"更多符号",exact:true}).tap();
          await tap("_");await custom.getByRole("button",{name:"符",exact:true}).tap();
        }else await tap(ch);
      }
      await custom.getByRole("button",{name:"123",exact:true}).tap();
      await custom.getByRole("button",{name:"符",exact:true}).tap();
      await custom.getByRole("button",{name:"更多符号",exact:true}).tap();await tap("=");
      await custom.getByRole("button",{name:"123",exact:true}).tap();await tap("1");
      await custom.getByRole("button",{name:"123",exact:true}).tap();
      assert.equal(await keyGrid.getAttribute("data-language"),"EN");
      await custom.getByRole("button",{name:"英文大写"}).tap();
      await custom.getByRole("button",{name:"空格",exact:true}).tap();
      await custom.getByRole("button",{name:"符",exact:true}).tap();await custom.getByRole("button",{name:"更多符号",exact:true}).tap();await tap("%");await custom.getByRole("button",{name:"符",exact:true}).tap();
      for(const ch of "command")await tap(ch);
      await custom.getByRole("button",{name:"符",exact:true}).tap();await custom.getByRole("button",{name:"更多符号",exact:true}).tap();await tap("%");await custom.getByRole("button",{name:"符",exact:true}).tap();
      await custom.getByRole("button",{name:"EN",exact:true}).tap();
      await custom.getByRole("button",{name:"符",exact:true}).tap();
      assert.equal(await custom.getByRole("button",{name:"中文符号",exact:true}).getAttribute("aria-pressed"),"true");
      await custom.getByRole("button",{name:"符",exact:true}).tap();
      assert.equal(await keyGrid.getAttribute("data-language"),"中");
      await custom.getByRole("button",{name:"EN",exact:true}).tap();
      assert.equal(await target.inputValue(),commandStart+"PROTON_LOG=1 %command%");
      const deleteCount = () => page.evaluate(() => window.calls.filter(([key]) => key === "Backspace").length);
      const stopTouch = type => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [] });
      const beginHold = async () => {
        const r = await keyGrid.getByRole("button", { name: "⌫", exact: true }).boundingBox();
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart",
          touchPoints: [{ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), id: 7 }] });
      };
      const waitDeletes = count => page.waitForFunction(n =>
        window.calls.filter(([key]) => key === "Backspace").length >= n, count);
      const assertStopped = async () => {
        const count = await deleteCount();
        await page.waitForTimeout(260);
        assert.equal(await deleteCount(), count);
      };
      const initialDeletes = await deleteCount();
      await tap("⌫");
      await waitDeletes(initialDeletes + 1);
      assert.equal(await deleteCount(), initialDeletes + 1);
      for (const [end, action] of [
        ["touchEnd", async () => {}],
        ["touchCancel", async () => {}],
        ["touchEnd", () => page.evaluate(() => window.dispatchEvent(new Event("blur")))],
        ["touchEnd", () => page.locator("#another").focus()],
        ["touchEnd", async () => {
          await custom.getByRole("button", { name: "123", exact: true }).click();
          assert.equal(await keyGrid.getAttribute("data-language"), "123");
        }],
        ["touchEnd", () => page.evaluate(() => window.product({ layout: "native" }))],
        ["touchEnd", () => page.evaluate(() => window.closeKeyboard())],
      ]) {
        await beginHold();
        await waitDeletes(await deleteCount() + 2);
        await action();
        const beforeRelease = await deleteCount();
        await stopTouch(end);
        assert.equal(await deleteCount(), beforeRelease);
        await assertStopped();
        await target.focus();
        await page.evaluate(() => { window.product({ layout: "t9" }); if (!document.querySelector('[role="grid"]')) window.openKeyboard(); });
        await page.locator('.df-t9:not([aria-busy])').waitFor();
      }
      await page.evaluate(() => { window.deferBack = true; });
      const deferredCount = await deleteCount();
      await beginHold();
      await page.waitForFunction(() => typeof window.resumeBack === "function");
      await stopTouch("touchEnd");
      await page.evaluate(() => { window.deferBack = false; window.resumeBack(); });
      await assertStopped();
      assert.equal(await deleteCount(), deferredCount);

      const propagated = await nav.evaluate(node => {
        let originalSeen = false;
        node.addEventListener("vgp_onbuttondown", event => { originalSeen = !event.defaultPrevented &&
          !node.querySelector("[data-df-owned-hidden]"); }, { once: true });
        node.dispatchEvent(new CustomEvent("vgp_onbuttondown", { bubbles: true, detail: { button: 9 } }));
        return originalSeen;
      });
      assert.equal(propagated, false);
      assert.equal(await custom.count(), 1);
      await custom.getByRole("button", { name: "6 MNO" }).evaluate(button => {
        const r = button.getBoundingClientRect();
        const cover = document.createElement("div");
        cover.id = "cover-key";
        cover.style.cssText = `position:fixed;z-index:2147483647;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
        document.body.append(cover);
        window.dispatchEvent(new Event("resize"));
      });
      await custom.waitFor({ state: "detached" });
      assert.match(await page.evaluate(() => window.probes.getReport().product), /部分按键被遮挡/);
      assert.equal(await page.locator("[data-df-owned-hidden]").count(), 0);
      await page.evaluate(() => {
        document.querySelector("#cover-key").remove();
        window.product({ layout: "t9" });
        window.throwSubmit = true;
      });
      await page.locator('.df-t9:not([aria-busy])').waitFor();
      await custom.getByRole("button", { name: "，", exact: true }).tap();
      await custom.waitFor({ state: "detached" });
      await page.evaluate(() => { window.throwSubmit = false; window.product({ layout: "t9" }); });
      await page.locator('.df-t9:not([aria-busy])').waitFor();
      await beginHold();
      await waitDeletes(await deleteCount() + 2);
      await page.evaluate(() => window.probes.stop());
      await stopTouch("touchEnd");
      await assertStopped();
      const diagnostics = await page.evaluate(() => window.probes.getDiagnostics());
      const seen = (event, result) => diagnostics.rows.some(row => row[2] === event && row[3] === result);
      assert.ok(diagnostics.rows.some(row => row[2] === 20 && row[3] === 1 && row[4] >= 0));
      assert.ok(seen(20, 2) && seen(21, 1));
      assert.ok(seen(22, 13));
      assert.ok(seen(23, 1) && seen(23, 2) && seen(23, 4));
      assert.ok(diagnostics.rows.every(row => row.every(Number.isInteger)));
      assert.deepEqual(exceptions, []);
      console.log("PASS M1 modal layout / per-key touch / case / repeat cancellation / fallback / numeric diagnostics");
    }
    await cdp.detach();
    await page.close();
    console.log(`PASS ${width}×${height} CSS px, touch + focus + Unicode guard + 50 lifecycle loops`);
  }
} finally {
  if (browser) await browser.close();
}
