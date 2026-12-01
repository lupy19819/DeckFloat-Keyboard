import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { compileModules } from '../scripts/build-offline.mjs';
const html=readFileSync(new URL('../prototype/mock.html',import.meta.url),'utf8');
const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
 .replace('import { loadSettings, saveSettings, defaults } from "/src/product/settings.js";','const {loadSettings,saveSettings,defaults}=window.__dfRequire("src/product/settings.ts");')
 .replace('import { createProbes } from "/src/adapters/steam/probes.js";','const {createProbes}=window.__dfRequire("src/adapters/steam/probes.ts");');
const {output}=compileModules({entry:false});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
try {
 const page=await browser.newPage({viewport:{width:960,height:540},hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setContent(html.replace(/<script type="module">[\s\S]*?<\/script>/,''));
 await page.addScriptTag({content:`Object.defineProperty(window,'localStorage',{value:{data:{},getItem(k){return this.data[k]||null},setItem(k,v){this.data[k]=v}}});`});
 await page.addScriptTag({content:output});await page.addScriptTag({content:script});
 await page.evaluate(()=>{window.deferOpen=true;window.product({layout:'t9'});window.openKeyboard()});
 await page.locator('.df-starting').waitFor();
 assert.equal(await page.locator('.df-t9').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(37, 42, 50, 0.7)');
 assert.equal(await page.locator('.df-t9').evaluate(el=>el.style.getPropertyValue('--df-key-alpha')),'0.8');
 assert.equal(await page.locator('[data-df-owned-hidden]').count(),1);
 assert.equal(await page.locator('[data-df-owned-hidden]').evaluate(el=>getComputedStyle(el).visibility),'hidden');
 // Native is hidden at first animation frame of a new recognized keyboard, even with RPC pending.
 await page.evaluate(()=>{window.closeKeyboard();window.ongoingStart.resolve();});
 await page.locator('.df-t9').waitFor({state:'detached'});
 const first=await page.evaluate(async()=>{window.openKeyboard();return await new Promise(resolve=>requestAnimationFrame(()=>resolve({hidden:!!document.querySelector('[data-df-owned-hidden]'),busy:!!document.querySelector('.df-starting')})));});
 assert.deepEqual(first,{hidden:true,busy:true});
 assert.equal(await page.evaluate(()=>window.imeCommands.length),0);
 await page.evaluate(()=>window.ongoingStart.resolve());
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 await page.getByRole('button',{name:'4 GHI',exact:true}).tap();
 await page.waitForFunction(()=>window.imeCommands.length===1);
 await page.evaluate(()=>window.closeKeyboard());await page.locator('.df-t9').waitFor({state:'detached'});
 // User can immediately recover native if cold start is slow.
 await page.evaluate(()=>window.openKeyboard());await page.locator('.df-starting').waitFor();
 await page.getByRole('button',{name:'使用原生键盘',exact:true}).tap();
 await page.locator('.df-t9').waitFor({state:'detached'});assert.equal(await page.locator('[data-df-owned-hidden]').count(),0);
 await page.evaluate(()=>{window.ongoingStart.resolve();window.closeKeyboard()});
 // Cold start timeout must restore native without late mount.
 await page.evaluate(()=>window.openKeyboard());await page.locator('.df-starting').waitFor();
 await page.locator('.df-t9').waitFor({state:'detached',timeout:8000});
 assert.equal(await page.locator('[data-df-owned-hidden]').count(),0);
 await page.evaluate(()=>window.ongoingStart.resolve());await page.waitForTimeout(200);
 assert.equal(await page.locator('.df-t9').count(),0);
 await page.evaluate(()=>{window.closeKeyboard();window.deferOpen=false;window.noIme=true;window.openKeyboard()});
 await page.waitForTimeout(250);assert.equal(await page.locator('.df-t9').count(),0);assert.equal(await page.locator('[data-df-owned-hidden]').count(),0);
 // RC13: real DOM/touch simulation, not SteamOS hardware.
 await page.evaluate(()=>{window.closeKeyboard();window.noIme=false;window.product({layout:'t9',opacity:55,autoAvoid:true,t9:{x:1,y:.8,width:320,height:280}});window.openKeyboard()});
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 const custom=page.locator('.df-t9');
 const before=await custom.boundingBox();
 const originalSettings=await page.evaluate(()=>window.getProductSettings().t9);
 assert.equal(await custom.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(37, 42, 50, 0.55)');
 assert.equal(await custom.evaluate(el=>getComputedStyle(el).opacity),'1');
 await custom.getByRole('button',{name:'6 MNO',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('.df-composing')?.textContent==='64');
 const appearanceOpens=await page.evaluate(()=>window.openCount);
 await page.evaluate(()=>window.product({opacity:35}));
 assert.equal(await custom.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(37, 42, 50, 0.35)');
 assert.equal(await custom.locator('.df-composing').textContent(),'64');
 assert.equal(await page.evaluate(()=>window.openCount),appearanceOpens);
 await page.evaluate(()=>window.product({opacity:70}));
 assert.equal(await custom.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(37, 42, 50, 0.7)');
 // Inspect an untouched key; touch CEF/Chromium can retain :active on the last tapped key.
 const restingKey=custom.getByRole('button',{name:'2 ABC',exact:true});
 assert.equal(await restingKey.evaluate(el=>el.matches(':active')),false);
 assert.equal(await restingKey.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(70, 79, 92, 0.8)');
 assert.equal(await custom.evaluate(el=>getComputedStyle(el).opacity),'1');
 assert.equal(await custom.locator('.df-composing').textContent(),'64');
 assert.equal(await page.evaluate(()=>window.openCount),appearanceOpens);
 console.log('PASS RC19 default panel 70%, key background 80%, no composition reset');
 await page.locator('#another').focus();
 await custom.getByRole('button',{name:'你',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#another').value==='你');
 assert.equal(await page.locator('#target').inputValue(),'');
 await page.evaluate(()=>{
  const menu=document.createElement('section'); menu.id='QuickAccess-Menu';
  menu.style.cssText='position:fixed;top:0;right:0;width:280px;height:100%;background:#344;z-index:5000';
  const input=document.createElement('input');input.id='sideText';menu.append(input);document.body.append(menu);
  window.owner.MenuStore.GetOpenSideMenu=()=>2;input.focus();window.event('focus');
 });
 await page.waitForFunction(()=>document.querySelector('.df-t9').getBoundingClientRect().right<=680);
 const moved=await custom.boundingBox();assert.ok(moved.x<before.x);
 assert.deepEqual(await page.evaluate(()=>window.getProductSettings().t9),originalSettings);
 await custom.getByRole('button',{name:'6 MNO',exact:true}).tap();
 await custom.getByRole('button',{name:'你',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#sideText').value==='你');
 await custom.getByRole('button',{name:'EN',exact:true}).tap();
 await custom.getByRole('button',{name:'英文全键盘'}).tap();
 await custom.getByRole('button',{name:'q',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#sideText').value==='你q');
 await page.evaluate(()=>{document.querySelector('#QuickAccess-Menu').remove();window.owner.MenuStore.GetOpenSideMenu=()=>0;document.querySelector('#target').focus();window.event('focus')});
 await page.waitForFunction(x=>Math.abs(document.querySelector('.df-t9').getBoundingClientRect().left-x)<1,before.x);
 assert.deepEqual(await custom.boundingBox(),before);
 await page.evaluate(()=>{const left=document.createElement('section');left.id='MainMenu-Menu';left.style.cssText='position:fixed;top:0;left:0;width:280px;height:100%';document.body.append(left);window.owner.MenuStore.GetOpenSideMenu=()=>1;});
 await page.waitForTimeout(250);assert.deepEqual(await custom.boundingBox(),before);
 await page.evaluate(()=>{document.querySelector('#MainMenu-Menu').remove();window.owner.MenuStore.GetOpenSideMenu=()=>0;window.closeKeyboard();});
 await custom.waitFor({state:'detached'});
 console.log('PASS RC13 same-document composition, opacity, sidebar Chinese/English, collision and restoration');
 // Independent document and independent virtual keyboard manager; only the engine
 // session is shared. Simulate Steam's active window changing.
 await page.evaluate(()=>{window.product({layout:'t9'});window.openKeyboard();});
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 await page.getByRole('button',{name:'6 MNO',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('.df-composing')?.textContent==='64');
 const openCount=await page.evaluate(()=>window.openCount),closeCount=await page.evaluate(()=>window.closedTokens.length);
 await page.evaluate(()=>{
  const frame=document.createElement('iframe');frame.id='secondWindow';frame.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;z-index:10000';document.body.append(frame);
  const d=frame.contentDocument;d.body.style.margin='0';d.body.innerHTML='<input id="secondText"><div id="layer"><div id="virtual keyboard"><section role="grid"></section></div></div>';
  const grid=d.querySelector('[role=grid]');grid.style.cssText='position:absolute;bottom:0;width:100%;height:200px;display:grid;grid-template-columns:repeat(5,1fr)';
  for(const ch of 'qwertasdfg'){const b=d.createElement('button');b.dataset.key=ch;b.dataset.keyRow='0';b.dataset.keyCol='0';b.textContent=ch;grid.append(b);}
  const second={BrowserWindow:frame.contentWindow,MainRunningAppID:7,History:{location:{pathname:'/keyboard'}},MenuStore:{GetOpenSideMenu:()=>0},
   VirtualKeyboardManager:{IsShowingVirtualKeyboard:{Value:true},IsVirtualKeyboardModal:{Value:true},HandleVirtualKeyDown(value){d.querySelector('#secondText').value+=value;}}};
  window.secondOwner=second;window.SteamUIStore.WindowStore.SteamUIWindows.push(second);window.SteamUIStore.ActiveWindowInstance=second;
  frame.contentWindow.focus();d.querySelector('#secondText').focus();window.event('focus');
 });
 const second=page.frameLocator('#secondWindow');
 await second.locator('.df-t9:not([aria-busy])').waitFor();
 assert.equal(await second.locator('.df-composing').textContent(),'64');
 assert.equal(await page.evaluate(()=>window.openCount),openCount);
 assert.equal(await page.evaluate(()=>window.closedTokens.length),closeCount);
 await second.getByRole('button',{name:'你',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#secondWindow').contentDocument.querySelector('#secondText').value==='你');
 assert.equal(await page.locator('#target').inputValue(),'');
 await second.getByRole('button',{name:'6 MNO',exact:true}).tap();
 await second.getByRole('button',{name:'你',exact:true}).waitFor();
 await page.evaluate(()=>{window.SteamUIStore.ActiveWindowInstance=window.owner;document.querySelector('#secondWindow').style.pointerEvents='none';document.querySelector('#target').focus();window.event('focus');});
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 assert.equal(await page.locator('.df-composing').textContent(),'64');
 assert.equal(await page.evaluate(()=>window.openCount),openCount);
 await page.evaluate(()=>{document.querySelector('#secondWindow').remove();window.SteamUIStore.WindowStore.SteamUIWindows=[window.owner];});
 await page.getByRole('button',{name:'你',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#target').value==='你');
 await page.evaluate(()=>window.closeKeyboard());await page.locator('.df-t9').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>window.closedTokens.length),closeCount+1);
 console.log('PASS RC13 multi-document native manager handoff, single engine and final close');
 // Real transition sequence: the source closes before destination keyboard exists.
 await page.evaluate(()=>{window.openKeyboard();});
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 await page.getByRole('button',{name:'6 MNO',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('.df-composing')?.textContent==='64');
 const parkOpens=await page.evaluate(()=>window.openCount);
 const parkCloses=await page.evaluate(()=>window.closedTokens.length);
 await page.evaluate(()=>{window.closeKeyboard({dismiss:false});});
 await page.locator('.df-t9').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>window.closedTokens.length),parkCloses);
 await page.waitForTimeout(150);
 await page.evaluate(()=>{
   window.owner.MenuStore.GetOpenSideMenu=()=>2;
   const menu=document.createElement('section');menu.id='QuickAccess-Menu';menu.style.cssText='position:fixed;right:0;top:0;width:280px;height:100%;z-index:5000';menu.innerHTML='<input id="parkTarget">';document.body.append(menu);
   window.openKeyboard();document.querySelector('#parkTarget').focus();window.event('focus');
 });
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 assert.equal(await page.locator('.df-composing').textContent(),'64');
 assert.equal(await page.evaluate(()=>window.openCount),parkOpens);
 await page.getByRole('button',{name:'你',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#parkTarget').value==='你');
 await page.evaluate(()=>{document.querySelector('#QuickAccess-Menu').remove();window.owner.MenuStore.GetOpenSideMenu=()=>0;window.closeKeyboard();});
 await page.locator('.df-t9').waitFor({state:'detached'});
 await page.waitForFunction(n=>window.closedTokens.length===n+1,parkCloses);
 // New independent keyboard after expiration must never inherit old text.
 await page.evaluate(()=>{window.openKeyboard();});
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 await page.getByRole('button',{name:'6 MNO',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('.df-composing')?.textContent==='64');
 const expired=await page.evaluate(()=>window.closedTokens.length);
 await page.evaluate(()=>{window.owner.MenuStore.GetOpenSideMenu=()=>2;window.closeKeyboard({dismiss:false});});
 await page.waitForFunction(n=>window.closedTokens.length===n+1,expired);
 await page.evaluate(()=>{window.owner.MenuStore.GetOpenSideMenu=()=>0;window.openKeyboard();});
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 assert.equal(await page.locator('.df-composing').textContent(),'中文 · 九键');
 await page.evaluate(()=>window.closeKeyboard());
 await page.locator('.df-t9').waitFor({state:'detached'});
 console.log('PASS RC13 delayed native handoff, bounded retention, expiration and fresh session');
 // RC14: reproduce the real report's full-width opaque keyboard-owned strip.
 // No global glass mutation; restore native surface after close/fallback.
 for(const shape of ['standalone','positioner-extra']){
   await page.evaluate(shape=>{
     const unrelated=document.createElement('div');unrelated.id='unrelatedGlass';unrelated.className='glass_BackgroundGlass_abc';unrelated.style.cssText='position:absolute;top:0;left:0;width:5px;height:5px;background:red';document.body.append(unrelated);
     window.openKeyboard(shape);
   },shape);
   await page.locator('.df-t9:not([aria-busy])').waitFor();
   const surface=page.locator('#layer [data-deckfloat-keyboard-surface]');
   assert.equal(await surface.count(),1);
   assert.equal(await surface.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
   assert.equal(await surface.evaluate(el=>getComputedStyle(el,'::before').backgroundColor),'rgba(0, 0, 0, 0)');
   assert.equal(await page.locator('#layer .glass_BackgroundGlass_abc').evaluate(el=>getComputedStyle(el).opacity),'0');
   assert.equal(await page.locator('#unrelatedGlass').evaluate(el=>getComputedStyle(el).opacity),'1');
   await page.evaluate(()=>{const old=document.querySelector('#layer .glass_BackgroundGlass_abc');const fresh=old.cloneNode();fresh.removeAttribute('data-deckfloat-glass');old.replaceWith(fresh);});
   await page.waitForFunction(()=>getComputedStyle(document.querySelector('#layer .glass_BackgroundGlass_abc')).opacity==='0');
   await page.getByRole('button',{name:'6 MNO',exact:true}).tap();
   await page.getByRole('button',{name:'你',exact:true}).tap();
   await page.evaluate(()=>window.closeKeyboard({retain:true}));
   await page.locator('.df-t9').waitFor({state:'detached'});
   assert.equal(await page.locator('#layer [data-deckfloat-keyboard-surface]').count(),0);
   assert.equal(await page.locator('#layer .glass_BackgroundGlass_abc').evaluate(el=>getComputedStyle(el).opacity),'1');
   await page.evaluate(()=>document.querySelector('#unrelatedGlass').remove());
 }
 console.log('PASS RC14 opaque native surface, extra wrapper, late glass replacement and scoped restoration');
 // RC15: layout reservation lives in a different registered CEF document.
 // Its Positioner has no keyboard grid, so RC14's ancestor-only scan cannot find it.
 await page.evaluate(()=>{
   const frame=document.createElement('iframe');frame.id='layoutWindow';frame.style.cssText='position:absolute;left:-2000px;top:0;width:960px;height:540px';document.body.append(frame);
   const d=frame.contentDocument;
   d.body.style.cssText='margin:0;height:100vh;display:flex;flex-direction:column';
   d.body.innerHTML='<main id="fullPage" style="flex:1;background:#567"></main><div class="native-positioner" style="position:relative;height:260px;width:100%"><div class="native-glass" style="position:absolute;inset:0;background:#000"></div></div>';
   window.layoutOwner={m_BrowserWindow:frame.contentWindow};
   window.SteamUIStore.WindowStore.SteamUIWindows.push(window.layoutOwner);
 });
 const layout=page.frameLocator('#layoutWindow');
 assert.equal((await layout.locator('#fullPage').boundingBox()).height,280);
 await page.evaluate(()=>window.openKeyboard());
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 assert.equal((await layout.locator('#fullPage').boundingBox()).height,540);
 assert.equal(await layout.locator('.native-glass').evaluate(el=>getComputedStyle(el).opacity),'0');
 assert.equal(await layout.locator('[data-df-window-overlay]').count(),1);
 await page.getByRole('button',{name:'6 MNO',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('.df-composing')?.textContent==='64');
 await page.getByRole('button',{name:'你',exact:true}).tap();
 await page.evaluate(()=>window.closeKeyboard());
 await page.locator('.df-t9').waitFor({state:'detached'});
 assert.equal((await layout.locator('#fullPage').boundingBox()).height,280);
 assert.equal(await layout.locator('.native-glass').evaluate(el=>getComputedStyle(el).opacity),'1');
 assert.equal(await layout.locator('[data-df-window-overlay]').count(),0);
 await page.evaluate(()=>{window.SteamUIStore.WindowStore.SteamUIWindows=[window.owner];document.querySelector('#layoutWindow').remove();});
 console.log('PASS RC15 independent CEF layout reservation release and restoration');
 // RC16: QAM host placeholder itself clips a full-height menu. Test the
 // exact upstream hash, preserved transform/width, and FullHeight exclusion.
 await page.evaluate(()=>{
   document.documentElement.style.setProperty('--basicui-header-height','40px');
   const menu=document.createElement('section');menu.id='qamHost';
   menu.className='_2orc8-PBheKd3BvuGXV6ZL';
   menu.style.cssText='position:fixed;right:0;top:40px;width:280px;height:220px;overflow:hidden;transform:translateX(0px);z-index:5000';
   menu.innerHTML='<div id="QuickAccess-Menu" style="height:500px;background:#345"><input id="qamText"><button id="qamBottom" style="position:absolute;bottom:10px;right:8px">底部操作</button></div>';
   document.body.append(menu);
   window.owner.MenuStore.GetOpenSideMenu=()=>2;
   window.openKeyboard();document.querySelector('#qamText').focus();window.event('focus');
 });
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 const qam=page.locator('#qamHost');
 assert.equal((await qam.boundingBox()).height,500);
 assert.equal((await qam.boundingBox()).width,280);
 assert.equal(await qam.evaluate(el=>getComputedStyle(el).transform),'matrix(1, 0, 0, 1, 0, 0)');
 await page.waitForFunction(()=>document.querySelector('.df-t9').getBoundingClientRect().right<=680);
 await page.getByRole('button',{name:'6 MNO',exact:true}).tap();
 await page.getByRole('button',{name:'你',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#qamText').value==='你');
 await page.evaluate(()=>document.querySelector('#qamHost').classList.add('_3ud27mXUQy5QSuYeKNy5LF'));
 assert.equal((await qam.boundingBox()).height,220);
 await page.evaluate(()=>document.querySelector('#qamHost').classList.remove('_3ud27mXUQy5QSuYeKNy5LF'));
 assert.equal((await qam.boundingBox()).height,500);
 await page.evaluate(()=>window.closeKeyboard());
 await page.locator('.df-t9').waitFor({state:'detached'});
 assert.equal((await qam.boundingBox()).height,220);
 await page.evaluate(()=>{document.querySelector('#qamHost').remove();document.documentElement.style.removeProperty('--basicui-header-height');window.owner.MenuStore.GetOpenSideMenu=()=>0;});
 console.log('PASS RC16 QAM host height, preserved width and transform, input, avoidance and rollback');
 // RC17: visibility flips before React unmounts. Sample rendered visibility
 // at every animation frame, rather than merely checking the final DOM.
 await page.evaluate(()=>window.openKeyboard());
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 const closingSample=await page.evaluate(async()=>{
   const grid=document.querySelector('#layer [role=grid]');
   window.closeKeyboard({retain:true});
   const frames=[];
   for(let i=0;i<12;i++)await new Promise(resolve=>requestAnimationFrame(()=>{
     frames.push({native:getComputedStyle(grid).visibility,child:getComputedStyle(grid.querySelector('button')).visibility,custom:!!document.querySelector('.df-t9')});resolve();
   }));
   return frames;
 });
 assert.ok(closingSample.every(f=>f.native==='hidden'&&f.child==='hidden'&&!f.custom),JSON.stringify(closingSample));
 assert.equal(await page.locator('[data-df-closing-native]').count(),1);
 // Reopen the very same DOM grid, with no React replacement, then intentionally
 // return to the native keyboard: guard cannot block the new session/fallback.
 await page.evaluate(()=>{
   window.owner.VirtualKeyboardManager.IsShowingVirtualKeyboard.Value=true;
   document.querySelector('#target').focus();window.event('visible',true);window.event('open');
 });
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 assert.equal(await page.locator('[data-df-closing-native]').count(),0);
 await page.getByRole('button',{name:'键盘工具',exact:true}).tap();
 await page.getByRole('button',{name:'原生键盘',exact:true}).tap();
 await page.locator('.df-t9').waitFor({state:'detached'});
 assert.equal(await page.locator('#layer [role=grid]').evaluate(el=>getComputedStyle(el).visibility),'visible');
 // On actual removal, no marker or stylesheet can accumulate.
 await page.evaluate(()=>{window.closeKeyboard();window.product({layout:'t9'});window.openKeyboard();});
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 await page.evaluate(()=>{window.closeKeyboard({retain:true});document.querySelector('#layer').replaceChildren();});
 await page.waitForFunction(()=>!Array.from(document.head.querySelectorAll('style')).some(s=>s.textContent.includes('[data-df-closing-native]')));
 await page.evaluate(()=>{window.openKeyboard();});
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 await page.evaluate(()=>{window.closeKeyboard({retain:true});});
 // RC20: real pointer taps, native-first behavior and cancellation.
 await page.evaluate(()=>{
   window.autoWakeCount=0;
   window.owner.VirtualKeyboardManager.SetVirtualKeyboardVisible=()=>{
     window.autoWakeCount++;
     const field=document.activeElement;
     window.openKeyboard();field.focus();window.event('focus');
   };
   window.owner.History.location.pathname='/library';
   window.product({layout:'t9',autoOpen:true});
   const wrap=document.createElement('div');wrap.id='wakeFixture';
   wrap.style.cssText='position:fixed;left:10px;top:70px;width:240px;z-index:5000;background:#333';
   wrap.innerHTML='<input id="wakeText" style="display:block"><textarea id="wakeArea" style="display:block"></textarea><input id="wakePass" type="password" style="display:block"><input id="wakeRead" readonly style="display:block"><input id="wakeMasked" style="-webkit-text-security:disc;display:block"><input id="wakeNone" inputmode="none" style="display:block">';
   document.body.append(wrap);
 });
 const wakeCount=()=>page.evaluate(()=>window.autoWakeCount);
 await page.locator('#wakeText').focus();
 await page.waitForTimeout(150);assert.equal(await wakeCount(),0);
 await page.locator('#wakeText').evaluate(el=>el.click());
 await page.waitForTimeout(150);assert.equal(await wakeCount(),0);
 for(const id of ['wakePass','wakeRead','wakeMasked','wakeNone']){
   await page.locator('#'+id).tap();await page.waitForTimeout(150);assert.equal(await wakeCount(),0,id);
 }
 await page.locator('#wakeText').tap();
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 assert.equal(await wakeCount(),1);
 await page.getByRole('button',{name:'6 MNO',exact:true}).tap();
 await page.getByRole('button',{name:'你',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#wakeText').value==='你');
 await page.locator('#wakeArea').tap();await page.waitForTimeout(150);
 assert.equal(await wakeCount(),1);
 await page.evaluate(()=>window.closeKeyboard());
 await page.waitForTimeout(150);assert.equal(await wakeCount(),1);
 await page.locator('#wakeArea').tap();await page.locator('.df-t9:not([aria-busy])').waitFor();
 assert.equal(await wakeCount(),2);
 await page.evaluate(()=>window.closeKeyboard());
 // A real native request during the click wins and prevents a duplicate.
 await page.evaluate(()=>document.querySelector('#wakeText').addEventListener('click',()=>window.openKeyboard(),{once:true}));
 await page.locator('#wakeText').tap();await page.locator('.df-t9:not([aria-busy])').waitFor();
 await page.waitForTimeout(150);assert.equal(await wakeCount(),2);
 await page.evaluate(()=>window.closeKeyboard());
 // Explicit dismiss between the tap and timer must not reopen.
 await page.evaluate(()=>document.querySelector('#wakeText').addEventListener('click',()=>window.event('close'),{once:true}));
 await page.locator('#wakeText').tap();await page.waitForTimeout(180);assert.equal(await wakeCount(),2);
 await page.evaluate(()=>window.product({autoOpen:false}));
 await page.locator('#wakeText').tap();await page.waitForTimeout(150);assert.equal(await wakeCount(),2);
 await page.evaluate(()=>{window.product({autoOpen:true});window.owner.History.location.pathname='/keyboard';});
 await page.locator('#wakeText').tap();await page.waitForTimeout(150);assert.equal(await wakeCount(),2);
 await page.evaluate(()=>{window.owner.History.location.pathname='/library';document.querySelector('#wakeFixture').remove();window.openKeyboard();});
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 // RC21: keep the live spelling rail beside expanded candidates.
 await page.evaluate(()=>{window.spellFixture=true;document.querySelector('#target').value='';});
 await page.getByRole('button',{name:'6 MNO',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('.df-composing')?.textContent==="wo'636");
 const rail=page.locator('.df-spell-choices');
 const oldRail=await rail.boundingBox();
 await page.getByRole('button',{name:'展开候选',exact:true}).tap();
 const expanded=page.locator('.df-expanded');
 assert.equal(await rail.isVisible(),true);
 assert.equal(await expanded.isVisible(),true);
 const expandedRail=await rail.boundingBox(),wordsBox=await expanded.boundingBox();
 assert.equal(expandedRail.x,oldRail.x);
 assert.equal(expandedRail.width,oldRail.width);
 assert.ok(expandedRail.height>=oldRail.height);
 assert.ok(expandedRail.y<oldRail.y);
 assert.ok(expandedRail.x+expandedRail.width<=wordsBox.x);
 await page.getByRole('button',{name:'下一页',exact:true}).tap();
 await expanded.getByRole('button',{name:'我门',exact:true}).waitFor();
 await page.getByRole('button',{name:'上一页',exact:true}).tap();
 await expanded.getByRole('button',{name:'我们',exact:true}).waitFor();
 await rail.getByRole('button',{name:'men',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('.df-composing')?.textContent==="wo'men");
 assert.equal(await expanded.isVisible(),true);
 await rail.getByRole('button',{name:'撤销拼音选择',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('.df-composing')?.textContent==="wo'636");
 await page.getByRole('button',{name:'收起候选',exact:true}).tap();
 assert.equal(await rail.isVisible(),true);
 assert.equal(await expanded.isVisible(),false);
 await page.getByRole('button',{name:'展开候选',exact:true}).tap();
 await expanded.getByRole('button',{name:'我们',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#target').value==='我们');
 assert.equal(await expanded.isVisible(),false);
 await page.evaluate(()=>{window.spellFixture=false;});
 console.log('PASS RC21 expanded spelling rail, paging, selection, undo, collapse and commit');
 // RC23: sixteen short candidates fit the candidate-only view.
 await page.evaluate(()=>{window.denseFixture=true;document.querySelector('#target').value='';});
 await page.getByRole('button',{name:'6 MNO',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('.df-composing')?.textContent==='64');
 await page.getByRole('button',{name:'展开候选',exact:true}).tap();
 assert.equal(await expanded.locator(':scope > button').count(),16);
 assert.equal(await page.locator('.df-footer').isVisible(),false);
 assert.equal(await page.getByRole('button',{name:'粘贴',exact:true}).isVisible(),false);
 assert.equal(await page.getByRole('button',{name:'键盘工具',exact:true}).isVisible(),false);
 assert.equal(await page.getByRole('button',{name:'删除拼音',exact:true}).isVisible(),true);
 assert.equal(await page.getByRole('button',{name:'重输拼音',exact:true}).isVisible(),true);
 assert.equal(await page.locator('.df-candidates').isVisible(),false);
 assert.equal(await page.locator('.df-selection-footer').isVisible(),true);
 assert.equal(await page.locator('.df-selection-footer').getByRole('button',{name:'下一页'}).count(),1);
 const visible=await expanded.evaluate(el=>{
   const rect=el.getBoundingClientRect();
   return [...el.children].every(btn=>{const r=btn.getBoundingClientRect();return r.top>=rect.top-1&&r.bottom<=rect.bottom+1&&r.left>=rect.left-1&&r.right<=rect.right+1;});
 });
 assert.equal(visible,true);
 // Swipe to page 2 and back. No word may be committed by a swipe.
 const bounds=await expanded.boundingBox();
 await page.mouse.move(bounds.x+bounds.width-18,bounds.y+16);await page.mouse.down();
 await page.mouse.move(bounds.x+18,bounds.y+16,{steps:6});await page.mouse.up();
 await expanded.getByRole('button',{name:'你好',exact:true}).waitFor();
 assert.equal(await page.locator('#target').inputValue(),'');
 await page.mouse.move(bounds.x+18,bounds.y+16);await page.mouse.down();
 await page.mouse.move(bounds.x+bounds.width-18,bounds.y+16,{steps:6});await page.mouse.up();
 await expanded.getByRole('button',{name:'睨',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#target').value==='睨');
 assert.equal(await page.evaluate(()=>window.imeCommands.at(-1)[1]),'select 15');
 assert.equal(await page.locator('.df-footer').isVisible(),true);
 await page.getByRole('button',{name:'6 MNO',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('.df-composing')?.textContent==='64');
 await page.getByRole('button',{name:'展开候选',exact:true}).tap();
 await page.getByRole('button',{name:'重输拼音',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('.df-composing')?.textContent==='中文 · 九键');
 assert.equal(await expanded.isVisible(),false);
 assert.equal(await page.locator('.df-footer').isVisible(),true);
 assert.equal(await page.locator('#target').inputValue(),'睨');
 await page.evaluate(()=>{window.denseFixture=false;});
 console.log('PASS RC23 candidate-only view, sixteen visible short candidates, exact sixteenth selection, reset and footer restoration');
 // RC22: actual close request (not Enter) and in-place editing menu.
 await page.evaluate(()=>{
   window.hideCount=0;
   window.owner.VirtualKeyboardManager.SetVirtualKeyboardHidden=()=>{window.hideCount++;window.closeKeyboard({retain:true});};
   window.closeKeyboard();window.openKeyboard();
 });
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 await page.getByRole('button',{name:'6 MNO',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('.df-composing')?.textContent==='64');
 const editsBefore=await page.evaluate(()=>({opens:window.openCount,commands:window.imeCommands.length}));
 await page.getByRole('button',{name:'键盘工具',exact:true}).tap();
 await page.getByRole('button',{name:'调整键盘位置与尺寸',exact:true}).tap();
 assert.equal(await page.locator('.df-edges').isVisible(),true);
 assert.equal(await page.locator('.df-footer').isVisible(),false);
 assert.equal(await page.locator('.df-composing').textContent(),'64');
 const beforeDrag=await page.evaluate(()=>window.getProductSettings().t9);
 const moveBox=await page.locator('.df-edges [data-df-edge="move"]').boundingBox();
 await page.mouse.move(moveBox.x+moveBox.width/2,moveBox.y+moveBox.height/2);
 await page.mouse.down();await page.mouse.move(moveBox.x+moveBox.width/2-36,moveBox.y+moveBox.height/2-16,{steps:6});await page.mouse.up();
 const afterDrag=await page.evaluate(()=>window.getProductSettings().t9);
 assert.notDeepEqual(afterDrag,beforeDrag);
 await page.getByRole('button',{name:'完成',exact:true}).tap();
 assert.deepEqual(await page.evaluate(()=>window.getProductSettings().t9),afterDrag);
 assert.equal(await page.locator('.df-edges').isVisible(),false);
 assert.equal(await page.locator('.df-footer').isVisible(),true);
 assert.equal(await page.locator('.df-composing').textContent(),'64');
 assert.deepEqual(await page.evaluate(()=>({opens:window.openCount,commands:window.imeCommands.length})),editsBefore);
 // Dismiss with unfinished spelling: no implicit commit or Enter.
 // A real touch tap must finish dispatch before the native surface disappears.
 const closeBefore=await page.evaluate(()=>({calls:window.calls.length,value:document.querySelector('#target').value}));
 await page.evaluate(()=>{
   const r=document.querySelector('.df-hide').getBoundingClientRect();
   const under=document.createElement('button');under.id='closeUnder';under.textContent='下层按钮';
   under.style.cssText='position:fixed;z-index:0;left:'+r.left+'px;top:'+r.top+'px;width:'+r.width+'px;height:'+r.height+'px';
   window.underEvents=[];window.closeOrder=[];
   for(const name of ['pointerdown','pointerup','touchstart','touchend','mousedown','mouseup','click'])under.addEventListener(name,()=>window.underEvents.push(name));
   document.body.insertBefore(under,document.querySelector('#layer'));
   for(const name of ['pointerup','touchend','mouseup','click'])window.addEventListener(name,e=>{
     if(e.composedPath().some(n=>n?.classList?.contains('df-hide')))window.closeOrder.push(name);
   },{capture:true});
   window.owner.VirtualKeyboardManager.SetVirtualKeyboardHidden=()=>{window.closeOrder.push('hide');window.hideCount++;window.closeKeyboard({retain:true});};
 });
 assert.equal(await page.evaluate(()=>{
   const b=document.querySelector('.df-hide'),r=b.getBoundingClientRect();
   return b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
 }),true,'test fixture must really be below the keyboard');
 await page.getByRole('button',{name:'收起键盘',exact:true}).tap();
 await page.locator('.df-t9').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>window.hideCount),1);
 assert.deepEqual(await page.evaluate(()=>({calls:window.calls.length,value:document.querySelector('#target').value})),closeBefore);
 assert.equal(await page.locator('[data-df-closing-native]').count(),1);
 await page.waitForTimeout(180);
 assert.equal(await page.locator('.df-t9').count(),0);
 const closeOrder=await page.evaluate(()=>window.closeOrder);
 assert.ok(closeOrder.includes('touchend'),JSON.stringify(closeOrder));
 assert.ok(closeOrder.indexOf('hide')>closeOrder.indexOf('touchend'),JSON.stringify(closeOrder));
 if(closeOrder.includes('click'))assert.ok(closeOrder.indexOf('hide')>closeOrder.indexOf('click'),JSON.stringify(closeOrder));
 assert.deepEqual(await page.evaluate(()=>window.underEvents),[]);
 // No invisible shield may prevent a deliberate next tap.
 assert.equal(await page.evaluate(()=>{const b=document.querySelector('#closeUnder'),r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));}),true,'underlying button must be reachable after dismissal');
 await page.locator('#closeUnder').tap();
 assert.ok((await page.evaluate(()=>window.underEvents)).includes('click'));
 await page.evaluate(()=>{document.querySelector('#closeUnder').remove();window.openKeyboard();});
 await page.locator('.df-t9:not([aria-busy])').waitFor();
 assert.equal(await page.locator('.df-composing').textContent(),'中文 · 九键');
 // Cancel compatibility click to exercise the bounded pointer-only fallback.
 await page.evaluate(()=>{
   window.closeOrder=[];
   document.querySelector('.df-hide').addEventListener('touchend',e=>e.preventDefault(),{once:true,passive:false});
 });
 await page.getByRole('button',{name:'收起键盘',exact:true}).tap();
 assert.equal(await page.evaluate(()=>window.hideCount),1);
 await page.locator('.df-t9').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>window.hideCount),2);
 const fallbackOrder=await page.evaluate(()=>window.closeOrder);
 assert.ok(fallbackOrder.includes('touchend')&&fallbackOrder.indexOf('hide')>fallbackOrder.indexOf('touchend'),JSON.stringify(fallbackOrder));
 assert.ok(!fallbackOrder.includes('click'),JSON.stringify(fallbackOrder));
 console.log('PASS RC25 close gesture drained before native hide; underlying touch/click untouched, next tap works, pointer-only fallback');
 console.log('PASS RC22 direct native dismissal without Enter, fresh reopen, in-place geometry controls and composition preservation');
 await page.evaluate(()=>{window.probes.stop();});
 console.log('PASS RC20 trusted click auto wake, native priority, dismissal, sensitive fields, disable and game route guard');
 assert.equal(await page.locator('[data-df-closing-native]').count(),0);
 assert.equal(await page.locator('#layer [role=grid]').evaluate(el=>getComputedStyle(el).visibility),'visible');
 console.log('PASS RC17 close frames, same-grid reopen, intentional native fallback, DOM removal and unload cleanup');
 assert.deepEqual(errors,[]);
 console.log('PASS RC4 pre-paint recognition, deferred start, user fallback, timeout, late reply, missing runtime');
}finally{await browser.close()}
