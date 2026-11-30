import test from 'node:test';
import assert from 'node:assert/strict';
import {languagePacks,packForLayout} from '../src/product/languages.ts';
test('registered language packs have stable unique ids and version',()=>{
 assert.equal(new Set(languagePacks.map(p=>p.id)).size, languagePacks.length);
 assert.ok(languagePacks.every(p=>p.apiVersion===1));
 assert.equal(packForLayout('t9').id,'zh-Hans-t9');
 assert.equal(packForLayout('native').engine,'steam');
 assert.equal(packForLayout('unknown').requiresRuntime,false);
 assert.equal(packForLayout('t9','steam-native').id,'zh-Hans-t9');
 assert.equal(packForLayout('native','zh-Hans-t9').id,'steam-native');
});
