// Optional integration test using the exact M1 Linux runtime, not a mock engine.
// node --experimental-strip-types tests/rime-edit.mjs /path/to/t9-runtime
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { applyKey } from '../src/product/edit.ts';
import { emptyContext } from '../src/product/t9.ts';
assert.ok(process.argv[2], 'supply the extracted t9-runtime path');
const runtime = resolve(process.argv[2]);
const state = await mkdtemp(join(tmpdir(), 'df-edit-'));
const child = spawn(join(runtime, 'rime-t9'), [join(runtime, 'shared'), state], {
  env: {...process.env, LD_LIBRARY_PATH: join(runtime, 'lib'), DECKFLOAT_RIME_QUIET: '1',
    DECKFLOAT_RIME_LUA_LIBRARY: join(runtime, 'lib/librime-lua.so')},
  stdio: ['pipe', 'pipe', 'ignore'],
});
const exited = once(child, 'exit');
const lines = createInterface({input: child.stdout})[Symbol.asyncIterator]();
let live = true;
const commits = [];
const io = {
  current: () => live,
  async action(command) {
    child.stdin.write(command + '\n');
    const line = await lines.next();
    assert.ok(!line.done, 'Rime exited');
    return {status: 'ready', context: JSON.parse(line.value)};
  },
  commit(text, editing = false) { commits.push([text, editing]); return true; },
};
try {
  await io.action('state');
  for (const suffix of ['，','。','0']) {
    let context = emptyContext;
    for (const digit of '98384') context = (await applyKey(context, digit, true, io)).context;
    const first = context.candidates[0];
    assert.equal(first, '组队');
    const result = await applyKey(context, suffix, false, io);
    assert.equal(result.context.preedit, '');
    assert.deepEqual(commits.splice(0), [[first + suffix, false]]);
    console.log('PASS actual Rime candidate + literal', suffix);
  }
  let context = emptyContext;
  for (const digit of '98384') context = (await applyKey(context, digit, true, io)).context;
  const original = io.action;
  io.action = async command => { const result = await original(command); live = false; return result; };
  assert.equal(await applyKey(context, '，', false, io), undefined);
  assert.deepEqual(commits, []);
  console.log('PASS actual Rime response discarded after simulated focus loss');
  live = true;
  io.action = original;
  const reset = await io.action('clear');
  assert.equal(reset.context.preedit, '');
  assert.equal(reset.context.commit, '');
  console.log('PASS engine clear after stale response');
} finally {
  child.stdin.end();
  await exited;
  await rm(state, {recursive:true,force:true});
}
