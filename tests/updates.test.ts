import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { requestInstall } from '../src/product/updates.ts';
test('only validated matching update requests open Decky confirmation', async () => {
  const sha256 = 'a'.repeat(64), version = '0.1.7-m1-rc.6';
  const offer = { status: 'available', current: '0.1.6-m1-rc.5', sha256, version };
  const result = { status: 'ready', path: `/tmp/${sha256}.zip`, sha256, version };
  const calls: unknown[][] = [];
  const host = { DeckyBackend: { call: async (...args: unknown[]) => { calls.push(args); } } };
  assert.equal(await requestInstall(host, offer, {...result, sha256: 'b'.repeat(64)}), false);
  assert.equal(await requestInstall(host, offer, {...result, path: 'https://example.org/bad.zip'}), false);
  assert.equal(await requestInstall({}, offer, result), false);
  assert.deepEqual(calls, []);
  assert.equal(await requestInstall(host, offer, result), true);
  assert.deepEqual(calls, [['utilities/install_plugin', `file://${result.path}`, 'DeckFloat Keyboard M0', version, sha256, 2]]);
});
