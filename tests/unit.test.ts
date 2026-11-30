import assert from "node:assert/strict";
import { test } from "node:test";
import { fit } from "../src/layout/geometry.ts";
import { avoidSidebars, overlaps } from "../src/product/avoidance.ts";

for (const [width, height] of [[1920, 1080], [1600, 900], [1280, 800]]) {
  test(`${width}x${height}: corners, center and clamping`, () => {
    const box = { width, height: 420 };
    for (const scale of [0.15, 0.45, 0.65, 0.95, 1.3]) {
      for (const x of [-1, 0, 0.5, 1, 2]) {
        for (const y of [-1, 0, 0.5, 1, 2]) {
          const rect = fit(box, { width, height }, { x, y, scale });
          assert.ok(rect.left >= 0 && rect.top >= 0);
          assert.ok(rect.left + box.width * rect.scale <= width + 1e-10);
          assert.ok(rect.top + box.height * rect.scale <= height + 1e-10);
          assert.ok(rect.scale >= 0.45 && rect.scale <= 1);
          if (x === 0.5) assert.equal(rect.left, rect.freeX / 2);
          if (y === 0.5) assert.equal(rect.top, rect.freeY / 2);
        }
      }
    }
  });
}

test("viewport shrink caps scale without changing normalized placement", () => {
  const box = { width: 1440, height: 480 };
  const geometry = { x: 1, y: 0.5, scale: 0.7 };
  assert.deepEqual(fit(box, { width: 360, height: 640 }, geometry),
    { scale: 0.25, freeX: 0, freeY: 520, left: 0, top: 260 });
  assert.equal(fit(box, { width: 1920, height: 1080 }, geometry).scale, 0.7);
});

test("diagnostic ring keeps only bounded numeric rows and drops disabled events", async () => {
  const { createLog, eventCodes } = await import("../src/diagnostics/log.ts");
  let ms = 0;
  const log = createLog(() => ms);
  log.record(1, "capture", 1);
  assert.equal(log.snapshot().rows.length, 0);
  log.setEnabled(true);
  log.setSteamBuild("test secret");
  assert.equal(log.snapshot().steamBuild, null);
  log.setSteamBuild(1794536281);
  for (let index = 0; index < 515; index++) {
    ms++;
    log.record(7, "touch", index % 8);
  }
  log.setEnabled(false);
  log.record(7, "touch", 1);
  const snapshot = log.snapshot();
  assert.equal(snapshot.dropped, 3);
  assert.equal(snapshot.steamBuild, 1794536281);
  assert.deepEqual(snapshot.rows[0], [4, 7, eventCodes.touch, 3]);
  assert.equal(snapshot.rows.at(-1)?.[0], 515);
  snapshot.rows[0][0] = 0;
  assert.equal(log.snapshot().rows[0][0], 4);
});

test("product profiles persist separately and reject invalid dimensions", async () => {
  const { defaults, loadSettings, saveSettings, viewportFrame } = await import("../src/product/settings.ts");
  let saved = "incompatible JSON";
  const storage = { getItem: () => saved, setItem: (_key: string, value: string) => { saved = value; } };
  assert.deepEqual(loadSettings(storage), defaults);
  const custom = { ...defaults, enabled: true, layout: "t9" as const,
    native: { x: 1, y: 0.4, width: 945, height: 402 } };
  saveSettings(storage, custom);
  assert.deepEqual(loadSettings(storage), custom);
  const bad = JSON.parse(saved);
  bad.native.width = 90000;
  bad.t9.height = "invalid";
  saved = JSON.stringify(bad);
  const loaded = loadSettings(storage);
  assert.equal(loaded.native.width, 2400);
  assert.equal(loaded.t9.height, defaults.t9.height);
  assert.deepEqual(viewportFrame(loaded.native, { width: 1280, height: 800 }, { width: 570, height: 235 }),
    { width: 1280, height: 402, left: 0, top: 159.20000000000002 });
});

test("sidebars displace only on collision, preserve preferred frame, and return when closed",()=>{
 const v={width:960,height:540},min={width:300,height:272},base={left:620,top:220,width:320,height:280};
 const right={left:660,top:0,width:300,height:540},left={left:0,top:0,width:300,height:540};
 assert.deepEqual(avoidSidebars(base,v,[left],min),base);
 const result=avoidSidebars(base,v,[right],min);
 assert.equal(result.left,332);assert.equal(result.width,320);assert.equal(result.top,220);assert.equal(overlaps(result,right),false);
 assert.deepEqual(avoidSidebars(base,v,[],min),base);
 assert.equal(base.left,620);
 const wide={left:0,top:220,width:800,height:280};
 assert.equal(avoidSidebars(wide,v,[left],min).width,652);
});

test("RC19 opacity defaults, old default migration, custom preservation and alpha mapping",async()=>{
 const {defaults,loadSettings,saveSettings,appearanceAlpha}=await import("../src/product/settings.ts");
 let saved="";
 const storage={getItem:()=>saved,setItem:(_key:string,value:string)=>{saved=value;}};
 assert.equal(loadSettings(storage).opacity,70);
 assert.deepEqual(appearanceAlpha(undefined),{panel:.7,keys:.8});
 assert.deepEqual(appearanceAlpha(70),{panel:.7,keys:.8});
 assert.deepEqual(appearanceAlpha(100),{panel:1,keys:1});
 for(const x of [20,35,55,70,85,100]){
  const a=appearanceAlpha(x);assert.ok(a.keys>=a.panel&&a.keys<=1);
 }
 saved=JSON.stringify({...defaults,version:1,opacity:55,t9:{...defaults.t9,x:.33}});
 const migrated=loadSettings(storage);
 assert.equal(migrated.opacity,70);assert.equal(migrated.t9.x,.33);
 saved=JSON.stringify({...defaults,version:1,opacity:85});
 assert.equal(loadSettings(storage).opacity,85);
 saveSettings(storage,{...migrated,opacity:55});
 assert.equal(loadSettings(storage).opacity,55);
});

test("RC20 auto-open defaults on and preserves explicit opt-out",async()=>{const {defaults,loadSettings,saveSettings}=await import("../src/product/settings.ts");let raw="";const storage={getItem:()=>raw,setItem:(_k:string,v:string)=>{raw=v}};assert.equal(loadSettings(storage).autoOpen,true);raw=JSON.stringify({version:1,layout:"t9"});assert.equal(loadSettings(storage).autoOpen,true);saveSettings(storage,{...defaults,autoOpen:false});assert.equal(loadSettings(storage).autoOpen,false);});
