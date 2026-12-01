import assert from "node:assert/strict";
import { test } from "node:test";
import { applyKey } from "../src/product/edit.ts";
import { emptyContext, symbolPages } from "../src/product/t9.ts";
import type { Context } from "../src/product/t9.ts";
import type { EditIO } from "../src/product/edit.ts";
const composing: Context = { ...emptyContext, preedit: "98 384", candidates: ["组队", "无对"] };
function fixture(next: Context = emptyContext) {
  const commands: string[] = [], commits: [string, boolean][] = [];
  let live = true;
  const io: EditIO = {
    current: () => live,
    async action(command) { commands.push(command); return { status: "ready", context: next }; },
    commit(text, editing = false) { commits.push([text, editing]); return true; },
  };
  return { commands, commits, io, invalidate: () => { live = false; } };
}
test("literal without composition submits directly exactly once", async () => {
  const f = fixture();
  await applyKey(emptyContext, "，", false, f.io);
  assert.deepEqual(f.commands, []);
  assert.deepEqual(f.commits, [["，", false]]);
});
for (const literal of ["，", "。", "0"]) test(`literal ${literal} resolves visible candidate atomically`, async () => {
  const f = fixture({ ...emptyContext, commit: "组队" });
  const result = await applyKey(composing, literal, false, f.io);
  assert.deepEqual(f.commands, ["select 0"]);
  assert.deepEqual(f.commits, [["组队" + literal, false]]);
  assert.equal(result?.notice, "");
});
test("no candidates preserves preedit and gives feedback", async () => {
  const f = fixture();
  const context = { ...composing, candidates: [] };
  const result = await applyKey(context, "，", false, f.io);
  assert.equal(result?.context, context);
  assert.ok(result?.notice);
  assert.deepEqual(f.commands, []);
  assert.deepEqual(f.commits, []);
});
test("partial conversion does not insert punctuation before unresolved syllables", async () => {
  const f = fixture({ ...composing, commit: "组", preedit: "384" });
  const result = await applyKey(composing, "，", false, f.io);
  assert.equal(result?.context.preedit, "384");
  assert.ok(result?.notice);
  assert.deepEqual(f.commits, [["组", false]]);
});
test("no commit from selection never inserts literal", async () => {
  const f = fixture({ ...composing, ok: false });
  const result = await applyKey(composing, "。", false, f.io);
  assert.ok(result?.notice);
  assert.deepEqual(f.commits, []);
});
test("late engine response after focus change must never commit", async () => {
  const f = fixture();
  f.io.action = async () => { f.invalidate(); return { status: "ready", context: { ...emptyContext, commit: "组队" } }; };
  assert.equal(await applyKey(composing, "，", false, f.io), undefined);
  assert.deepEqual(f.commits, []);
});
test("stale before execution never calls engine or target", async () => {
  const f = fixture(); f.invalidate();
  assert.equal(await applyKey(composing, "select 0", true, f.io), undefined);
  assert.deepEqual(f.commands, []); assert.deepEqual(f.commits, []);
});
test("normal candidate selection preserves original commit behavior", async () => {
  const f = fixture({ ...emptyContext, commit: "组队" });
  await applyKey(composing, "select 1", true, f.io);
  assert.deepEqual(f.commands, ["select 1"]); assert.deepEqual(f.commits, [["组队", false]]);
});
test("backspace and space with no composition retain native behavior", async () => {
  const f = fixture({ ...emptyContext, ok: false });
  await applyKey(emptyContext, "back", true, f.io);
  await applyKey(emptyContext, "space", true, f.io);
  assert.deepEqual(f.commits, [["Backspace", true], [" ", false]]);
});
test("backspace during composition does not erase committed game text", async () => {
  const f = fixture({ ...composing, ok: false });
  await applyKey(composing, "back", true, f.io);
  assert.deepEqual(f.commits, []);
});
test("unexpected commit during clear fails closed", async () => {
  const f = fixture({ ...emptyContext, commit: "旧输入" });
  await assert.rejects(applyKey(composing, "clear", true, f.io), /unexpected reset commit/);
  assert.deepEqual(f.commits, []);
});
test("engine failure and commit rejection do not retry", async () => {
  const f = fixture(); f.io.action = async () => ({ status: "failed" });
  await assert.rejects(applyKey(composing, "，", false, f.io), /engine/);
  assert.deepEqual(f.commits, []);
  let count = 0; f.io.commit = () => { count++; return false; };
  await assert.rejects(applyKey(emptyContext, "。", false, f.io), /commit/);
  assert.equal(count, 1);
});
test("return confirms composition without sending Enter on the same press", async () => {
  const f = fixture({ ...emptyContext, commit: "哥哥" });
  await applyKey(composing, "enter", true, f.io);
  assert.deepEqual(f.commands,["select 0"]);
  assert.deepEqual(f.commits,[["哥哥",false]]);
  const idle = fixture(); await applyKey(emptyContext,"enter",true,idle.io);
  assert.deepEqual(idle.commands,[]); assert.deepEqual(idle.commits,[["Enter",true]]);
});
test("return cannot submit unresolved composition without candidates", async () => {
  const f = fixture(); const c = {...composing,candidates:[]};
  assert.equal((await applyKey(c,"enter",true,f.io))?.context,c);
  assert.deepEqual(f.commands,[]); assert.deepEqual(f.commits,[]);
});
test("backspace on locked spelling undoes the lock, never deletes committed text", async () => {
  const f = fixture({...composing,preedit:"4 4"});
  const r = await applyKey({...composing,canUndoSpell:true},"back",true,f.io);
  assert.equal(r?.context.preedit,"4 4"); assert.deepEqual(f.commands,["unspell"]); assert.deepEqual(f.commits,[]);
});

test("paste is explicit and never consumes a composition or calls the engine",async()=>{
  const f=fixture(); let count=0; f.io.paste=()=>{count++;return true};
  const r=await applyKey(composing,"paste",true,f.io); assert.match(r?.notice??"",/先选词/); assert.equal(count,0);
  await applyKey(emptyContext,"paste",true,f.io); assert.equal(count,1); assert.deepEqual(f.commands,[]); assert.deepEqual(f.commits,[]);
  f.invalidate(); await applyKey(emptyContext,"paste",true,f.io); assert.equal(count,1);
});
test("unavailable paste gives feedback without fallback text",async()=>{
 const f=fixture(); assert.match((await applyKey(emptyContext,"paste",true,f.io))?.notice??"",/粘贴不可用/); assert.deepEqual(f.commands,[]);assert.deepEqual(f.commits,[]);
});

test("English symbol groups cover all 32 ASCII punctuation characters exactly once",async()=>{
  const expected=Array.from({length:94},(_,i)=>String.fromCharCode(i+33)).filter(ch=>!/[A-Za-z0-9]/.test(ch));
  const marks=Array.from(symbolPages.slice(1).join(""));
  assert.equal(marks.length,32);
  assert.deepEqual(marks.sort(),expected.sort());
  const f=fixture();
  for(const ch of marks)await applyKey(emptyContext,ch,false,f.io);
  assert.deepEqual(f.commits,marks.map(ch=>[ch,false]));
  assert.deepEqual(f.commands,[]);
});

test("selected candidate plus space is atomic and never defaults to first",async()=>{
  const f=fixture({...emptyContext,commit:"无对"});
  await applyKey(composing,"select-space 1",true,f.io);
  assert.deepEqual(f.commands,["select 1"]);assert.deepEqual(f.commits,[["无对 ",false]]);
});
test("partial selected candidate never inserts premature space",async()=>{
  const f=fixture({...composing,commit:"组",preedit:"384"});
  await applyKey(composing,"select-space 0",true,f.io);
  assert.deepEqual(f.commits,[["组",false]]);
});
test("invalid selection and stale recipient cannot commit space",async()=>{
  const f=fixture();await applyKey(composing,"select-space 99",true,f.io);assert.deepEqual(f.commands,[]);
  f.io.action=async()=>{f.invalidate();return {status:"ready",context:{...emptyContext,commit:"组队"}}};
  assert.equal(await applyKey(composing,"select-space 0",true,f.io),undefined);assert.deepEqual(f.commits,[]);
});
