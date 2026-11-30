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
 await page.evaluate(()=>window.probes.stop());assert.deepEqual(errors,[]);
 console.log('PASS RC4 pre-paint recognition, deferred start, user fallback, timeout, late reply, missing runtime');
}finally{await browser.close()}
