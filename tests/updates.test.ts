import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { requestInstall, createUpdateFlow } from '../src/product/updates.ts';
import type { PreparedUpdate, UpdateOffer } from '../src/product/updates.ts';
import { currentVersion } from '../src/product/version.ts';

const sha256 = 'a'.repeat(64), version = '0.1.8-m1-rc.7';
const offer = { status: 'available', current: currentVersion, sha256, version };
const result = { status: 'ready', path: '/tmp/' + sha256 + '.zip', sha256, version };
function fixture() {
  const calls: unknown[][] = [];
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  const host = { DeckyBackend: {
    call: async (...args: unknown[]) => { calls.push(args); },
    addEventListener(event: string, fn: (...args: unknown[]) => void) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn);
    },
    removeEventListener(event: string, fn: (...args: unknown[]) => void) { listeners.get(event)?.delete(fn); },
  } };
  return {host, calls, listeners, emit(event: string, ...args: unknown[]) { listeners.get(event)?.forEach(fn => fn(...args)); }};
}
test('only validated matching update requests open Decky confirmation', async () => {
  const {host,calls} = fixture();
  assert.equal(await requestInstall(host, offer, {...result, sha256: 'b'.repeat(64)}), false);
  assert.equal(await requestInstall(host, offer, {...result, path: 'https://example.org/bad.zip'}), false);
  assert.equal(await requestInstall({}, offer, result), false);
  assert.deepEqual(calls, []);
  assert.equal(await requestInstall(host, offer, result), true);
  assert.deepEqual(calls, [['utilities/install_plugin', 'file://' + result.path, 'DeckFloat Keyboard M0', version, sha256, 2]]);
});
test('duplicate checks and same-frame installs are locked, native cancel can retry', async () => {
  const {host,calls,emit,listeners} = fixture();
  let checks=0, prepares=0;
  let resolve!: (value: PreparedUpdate) => void;
  const flow=createUpdateFlow(host, async()=>{checks++; return offer}, async()=>{prepares++; return new Promise(r=>{resolve=r})});
  await Promise.all([flow.check(),flow.check()]);
  assert.equal(checks,1); assert.equal(flow.getSnapshot().phase,'available');
  const first=flow.install(); await flow.install(); await flow.check();
  assert.equal(prepares,1); assert.equal(checks,1); assert.equal(flow.getSnapshot().phase,'preparing');
  resolve(result); await first; await flow.install();
  assert.equal(calls.length,1); assert.equal(flow.getSnapshot().phase,'confirmation');
  flow.returnFromDialog(); assert.deepEqual(flow.getSnapshot().offer,offer);
  const second=flow.install(); resolve(result); await second;
  assert.equal(calls.length,2); emit('loader/plugin_download_start','Other plugin');
  assert.equal(flow.getSnapshot().phase,'confirmation');
  emit('loader/plugin_download_start','DeckFloat Keyboard M0');
  assert.equal(flow.getSnapshot().phase,'installing'); flow.returnFromDialog(); await flow.install(); await flow.check();
  assert.equal(calls.length,2); assert.equal(flow.getSnapshot().phase,'installing');
  emit('loader/plugin_download_finish','DeckFloat Keyboard M0');
  assert.equal(flow.getSnapshot().phase,'verify'); assert.doesNotMatch(flow.getSnapshot().message,/更新成功/);
  flow.recover(); assert.equal(flow.getSnapshot().phase,'idle');
  flow.stop(); assert.ok([...listeners.values()].every(x=>x.size===0));
});
test('check outcomes are distinct and version mismatch fails closed',async()=>{
  const {host}=fixture();
  let next: UpdateOffer={status:'auth',current:currentVersion};
  const flow=createUpdateFlow(host,async()=>next,async()=>result);
  for(const status of ['auth','pending','current','rate','network']){
    next={status,current:currentVersion,version};
    await flow.check();
    assert.equal(flow.getSnapshot().phase,['auth','pending','current'].includes(status)?status:'error');
    assert.ok(flow.getSnapshot().message);
  }
  next={...offer,current:'old'}; await flow.check();
  assert.equal(flow.getSnapshot().phase,'error'); assert.equal(flow.getSnapshot().offer,null);
  next=offer;await flow.check();flow.dismiss();assert.equal(flow.getSnapshot().phase,'idle');
  flow.stop();
});
test('download failure preserves retry; no stale install after unload or changed release',async()=>{
  const {host,calls}=fixture();
  let next:PreparedUpdate={status:'checksum'};
  const flow=createUpdateFlow(host,async()=>offer,async()=>next);
  await flow.check();await flow.install();assert.equal(flow.getSnapshot().phase,'available'); assert.deepEqual(flow.getSnapshot().offer,offer);
  next={status:'changed'};await flow.install();assert.equal(flow.getSnapshot().phase,'error');assert.equal(flow.getSnapshot().offer,null);
  assert.equal(calls.length,0);
  let resolve!: (value:PreparedUpdate)=>void;
  const pending=createUpdateFlow(host,async()=>offer,()=>new Promise(r=>{resolve=r}));
  await pending.check();const task=pending.install();pending.stop();resolve(result);await task;
  assert.equal(calls.length,0);flow.stop();
});
test('unsupported loader does not download; ambiguous RPC result does not retry automatically',async()=>{
  let prepares=0;
  const unsupported=createUpdateFlow({},async()=>offer,async()=>{prepares++;return result});
  await unsupported.check();await unsupported.install();assert.equal(prepares,0);assert.equal(unsupported.getSnapshot().phase,'available');
  const {host}=fixture();
  host.DeckyBackend.call=async()=>{throw Error('disconnected')};
  const flow=createUpdateFlow(host,async()=>offer,async()=>result);
  await flow.check();await flow.install();assert.equal(flow.getSnapshot().phase,'verify');
  await flow.install();assert.equal(flow.getSnapshot().phase,'verify');flow.stop();unsupported.stop();
});
