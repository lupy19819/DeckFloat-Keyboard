// No HTTP server required. Use Chromium about:blank, in-memory transpilation and a real Rime backend.
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { compileModules } from '../scripts/build-offline.mjs';
const root=new URL('../',import.meta.url);
const runtime=process.argv[2];
assert.ok(runtime,'Pass extracted RC.1 t9-runtime directory');
const html=readFileSync(new URL('prototype/mock.html',root),'utf8');
const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
 .replace('import { loadSettings, saveSettings, defaults } from "/src/product/settings.js";','const {loadSettings,saveSettings,defaults}=window.__dfRequire("src/product/settings.ts");')
 .replace('import { createProbes } from "/src/adapters/steam/probes.js";','const {createProbes}=window.__dfRequire("src/adapters/steam/probes.ts");')
 .replace(/ime: \{[\s\S]*?\n      \}\n    \}\);/,`ime: {open:(...args)=>window.dfRpc('open',args), action:(...args)=>window.dfRpc('action',args), cancel:(...args)=>window.dfRpc('cancel',args), close:(...args)=>window.dfRpc('close',args)}\n    });`);
const {output}=compileModules({entry:false});
const b=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
console.log('Chromium',b.version());
try {
 for(const [width,height,dpr] of [[960,540,2],[1280,720,1.5],[1920,1080,1]].filter(v=>!process.env.DF_VIEWPORT||v[0]===Number(process.env.DF_VIEWPORT))) {
  const child=spawn('python3',['-B',decodeURIComponent(new URL('tests/rc2-engine.py',root).pathname),runtime],{stdio:['pipe','pipe','inherit']});
  const exit=once(child,'exit');
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  let chain=Promise.resolve();
  const rpcResults=[];
  const rpc=(method,args)=>{
   const work=chain.then(async()=>{child.stdin.write(JSON.stringify({method,args})+'\n');const next=await lines.next();assert.ok(!next.done);const result=JSON.parse(next.value);rpcResults.push({method,result});return result;});
   chain=work.catch(()=>{});return work;
  };
  const page=await b.newPage({viewport:{width,height},deviceScaleFactor:dpr,hasTouch:true,isMobile:false});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  try {
   await page.exposeFunction('dfRpc',rpc);
   await page.setContent(html.replace(/<script type="module">[\s\S]*?<\/script>/,''));
   await page.addScriptTag({content:`Object.defineProperty(window,'localStorage',{value:{data:{},getItem(k){return this.data[k]||null},setItem(k,v){this.data[k]=v}}});`});
   await page.addScriptTag({content:output});await page.addScriptTag({content:script});
   await page.evaluate(()=>{window.productLogging=true;window.product({layout:'t9',t9:{x:1,y:1,width:300,height:272}});window.openKeyboard();});
   const custom=page.getByLabel('DeckFloat 九键');const ready=()=>page.locator('.df-t9:not([aria-busy])').waitFor({timeout:15000});await ready();
   const tap=async(name,scope=custom)=>scope.getByRole('button',{name,exact:true}).tap();
   const composing=()=>custom.locator('.df-composing').textContent();
   const waitComp=async(text)=>page.waitForFunction(t=>document.querySelector('.df-composing')?.textContent===(t||'中文 · 九键'),text,{timeout:5000});
   const target=page.locator('#target');
   const audit=async()=>{
    const bad=await custom.evaluate(el=>{const bounds=el.getBoundingClientRect();return [...el.querySelectorAll('.df-bar button,.df-edges button,.df-keys button,.df-footer button,.df-candidates > button,.df-tools button')].flatMap(k=>{const r=k.getBoundingClientRect();if(!r.width||!r.height)return [];const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !k.contains(hit)||r.left<bounds.left-.5||r.top<bounds.top-.5||r.right>bounds.right+.5||r.bottom>bounds.bottom+.5?[{key:k.textContent,box:[r.x,r.y,r.width,r.height],bounds:[bounds.x,bounds.y,bounds.width,bounds.height]}]:[];});});
    assert.deepEqual(bad,[]);
   };
   await audit();
   const idleKeys=await custom.locator('.df-keys button').evaluateAll(a=>a.map(k=>{let r=k.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}));
   if(process.env.DF_SCREENSHOTS){mkdirSync(process.env.DF_SCREENSHOTS,{recursive:true});await custom.screenshot({path:process.env.DF_SCREENSHOTS+'/idle-'+width+'.png'});}
   await tap('4 GHI');await tap('4 GHI');await waitComp('4 4');
   assert.deepEqual(await custom.locator('.df-keys button').evaluateAll(a=>a.map(k=>{let r=k.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})),idleKeys);
   if(process.env.DF_SCREENSHOTS){await custom.screenshot({path:process.env.DF_SCREENSHOTS+'/composing-'+width+'.png'});}
   // Scroll the actual left rail with a touch gesture, without selecting a syllable.
   const rail=custom.locator('.df-spell-choices');const rr=await rail.boundingBox();
   const scrollCDP=await page.context().newCDPSession(page);
   const tx=Math.round(rr.x+rr.width/2), ty=Math.round(rr.y+rr.height-12);
   await scrollCDP.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:tx,y:ty,id:7}]});
   for(let d=12;d<110;d+=16){await scrollCDP.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:tx,y:ty-d,id:7}]});await page.waitForTimeout(18);}
   await scrollCDP.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await page.waitForTimeout(150);
   assert.equal(await composing(),'4 4');assert.ok(await rail.evaluate(e=>e.scrollTop)>0,'pinyin rail must scroll with touch');
   await rail.evaluate(e=>e.scrollTop=0);await page.waitForTimeout(100);await scrollCDP.detach();
   // Repeated native events and freshly allocated metadata with the same recipient are not resets.
   for(let i=0;i<10;i++) {await page.evaluate(()=>{window.owner.VirtualKeyboardManager.m_ActiveElementProps={onTextEntered:()=>{}};window.event('focus');window.event('target');window.event('open');});await page.waitForTimeout(80);}
   assert.equal(await composing(),'4 4');
   const propagation=await page.evaluate(()=>{let seen=0;const nav=document.querySelector('[id="virtual keyboard"]');nav.addEventListener('vgp_onbuttondown',()=>seen++);for(const button of [1,2,9,10,19,28,0]){nav.dispatchEvent(new CustomEvent('vgp_onbuttondown',{bubbles:true,cancelable:true,detail:{button}}));nav.dispatchEvent(new CustomEvent('vgp_onbuttonup',{bubbles:true,cancelable:true,detail:{button}}));}return seen;});
   assert.equal(propagation,1); // passive capacitive event only
   assert.equal(await composing(),'4 4');
   // Preserve composition through temporary lost active window and body focus.
   await page.evaluate(()=>{window.SteamUIStore.ActiveWindowInstance=undefined;window.event('focus');setTimeout(()=>{window.SteamUIStore.ActiveWindowInstance=window.owner;window.event('focus');},40);});
   await page.waitForTimeout(220);assert.equal(await composing(),'4 4');
   await page.evaluate(()=>{window.owner.VirtualKeyboardManager.m_ActiveElementProps={};document.activeElement.blur();window.event('focus');});await page.waitForTimeout(80);await target.focus();await page.waitForTimeout(80);assert.equal(await composing(),'4 4');
   // Real Rime choice locking and undo.
   const spelling=custom.locator('.df-spell-choices');
   await tap('ge',spelling);await waitComp("ge'4");
   await custom.getByRole('button',{name:'哥哥',exact:true}).waitFor();
   await tap('ge',spelling);await waitComp("ge'ge");
   if(process.env.DF_SCREENSHOTS){await custom.screenshot({path:process.env.DF_SCREENSHOTS+'/selected-'+width+'.png'});}
   await tap('撤销拼音选择',spelling);await waitComp("ge'4");
   await tap('撤销拼音选择',spelling);await waitComp('4 4');
   await tap('ge',spelling);await waitComp("ge'4");
   await tap('展开候选');await custom.locator('.df-expanded').waitFor();await audit();if(process.env.DF_SCREENSHOTS){await custom.screenshot({path:process.env.DF_SCREENSHOTS+'/expanded-'+width+'.png'});}await tap('下一页');await custom.getByText('更多候选 · 第 2 页',{exact:true}).waitFor();await tap('上一页');await custom.getByText('更多候选 · 第 1 页',{exact:true}).waitFor();await tap('收起候选');await tap('哥哥');await page.waitForFunction(()=>document.querySelector('#target').value==='哥哥');
   // Ordinary target changes retain preedit; sensitive targets clear it.
   await tap('4 GHI');await waitComp('4');await page.locator('#another').focus();await waitComp('4');await tap('⌫');await waitComp('');
   await tap('2 ABC');await waitComp('2');await page.locator('#secret').focus();await waitComp('');
   const before=await page.evaluate(()=>window.calls.length);await tap('，');await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>window.calls.length),before);assert.equal(await page.locator('#secret').inputValue(),'');
   await target.focus();
   await tap('键盘工具');await custom.getByRole('button',{name:'原生键盘',exact:true}).waitFor();await audit();await tap('返回键盘');await audit();
   await tap('EN');await tap('a');await tap('英文大写');await tap('B');
   await page.waitForFunction(()=>document.querySelector('#target').value==='哥哥aB');
   const deletion=custom.getByRole('button',{name:'⌫',exact:true});
   const dr=await deletion.boundingBox(); const dc=await page.context().newCDPSession(page);
   const beforeDelete=await page.evaluate(()=>window.calls.filter(([v])=>v==='Backspace').length);
   await dc.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:Math.round(dr.x+dr.width/2),y:Math.round(dr.y+dr.height/2),id:5}]});
   await page.waitForFunction(n=>window.calls.filter(([v])=>v==='Backspace').length>=n+2,beforeDelete);
   await dc.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   const afterDelete=await page.evaluate(()=>window.calls.filter(([v])=>v==='Backspace').length);
   await page.waitForTimeout(250);assert.equal(await page.evaluate(()=>window.calls.filter(([v])=>v==='Backspace').length),afterDelete);
   await dc.detach();
   for(const mode of ['123','符','符']) {await tap(mode);await audit();}
   // Editing toolbar replaces the mode row and must not cover normal input controls.
   await page.evaluate(()=>window.product({layout:'t9',t9:{x:1,y:1,width:300,height:272}},true));await ready();await custom.locator('[data-df-edge=move]').waitFor();await audit();
   const move=custom.locator('[data-df-edge=move]'); const r=await move.boundingBox();
   const cdp=await page.context().newCDPSession(page);
   const touch=async(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
   const x=Math.round(r.x+r.width/2),y=Math.round(r.y+r.height/2);
   await touch('touchStart',[{x,y,id:1}]);await touch('touchMove',[{x:x-140,y:y-90,id:1}]);await touch('touchEnd',[]);await page.waitForTimeout(100);await audit();
   const first=await custom.boundingBox();assert.ok(first.x<width-350);
   for(const [name,dx,dy] of [['width',55,0],['height',0,45]]) {
    const rr=await custom.locator(`[data-df-edge=${name}]`).boundingBox();const xx=Math.round(rr.x+rr.width/2),yy=Math.round(rr.y+rr.height/2);
    await touch('touchStart',[{x:xx,y:yy,id:3}]);await touch('touchMove',[{x:xx+dx,y:yy+dy,id:3}]);await touch('touchEnd',[]);await page.waitForTimeout(60);await audit();
   }
   const rect=await custom.boundingBox();assert.ok(rect.width>first.width+40&&rect.height>first.height+30);
   await page.evaluate(()=>window.closeKeyboard());await custom.waitFor({state:'detached'});
   await page.evaluate(()=>window.openKeyboard());await ready();assert.deepEqual(await custom.boundingBox(),rect);
   assert.ok(rpcResults.filter(r=>r.method==='open').at(-1).result.reused,'normal close must reuse Rime');
   await audit();
   // Check waiting without input for 15s in one viewport; remaining viewports run quick tests.
   if(width===960){
    await tap('4 GHI');await tap('4 GHI');await waitComp('4 4');
    for(let i=0;i<15;i++){await page.evaluate(()=>{window.event('focus');window.event('target');window.event('open');});await page.waitForTimeout(1000);assert.equal(await composing(),'4 4');}
    if(process.env.DF_SCREENSHOTS){mkdirSync(process.env.DF_SCREENSHOTS,{recursive:true});await page.screenshot({path:process.env.DF_SCREENSHOTS+'/rc3-edit-960.png'});}
   }
   // In-game modal fixture: body focus accepted, but password target never accepted.
   await page.evaluate(()=>{window.product({layout:'t9'},false);document.activeElement.blur();window.owner.MainRunningAppID=23;window.owner.VirtualKeyboardManager.m_currentVirtualKeyboardRef={};window.owner.VirtualKeyboardManager.m_ActiveElementProps={};});
   await ready();await custom.locator('.df-bar').waitFor();await tap('4 GHI');await waitComp('4');
   const modalCalls=await page.evaluate(()=>window.calls.length);
   await tap('个');await page.waitForFunction(n=>window.calls.length===n+1,modalCalls);
   assert.deepEqual(await page.evaluate(()=>window.calls.at(-1)),['个',false]);
   await tap('4 GHI');await waitComp('4');const beforeReturn=await page.evaluate(()=>window.calls.length);await tap('回车');await waitComp('');assert.equal(await page.evaluate(()=>window.calls.length),beforeReturn+1);assert.notEqual(await page.evaluate(()=>window.calls.at(-1)[0]),'Enter');await tap('回车');await page.waitForFunction(()=>window.calls.at(-1)[0]==='Enter');
   await page.evaluate(()=>window.probes.stop());await custom.waitFor({state:'detached'});assert.equal(await page.locator('[data-df-owned-hidden]').count(),0);
   assert.deepEqual(errors,[]);console.log(`PASS RC3 real Rime + DOM + touch + focus + gamepad + geometry ${width}x${height} DPR ${dpr}`);
  }finally {await page.close();child.stdin.end();await exit;}
 }
}finally{await b.close();}
