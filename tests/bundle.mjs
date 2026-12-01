import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const current=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8")).version;

const connected = [];
const pickerCalls = [];
const installed = [];
const updates = [];
let runtimeStatus = "missing";
let updateStatus = "available";
const version = current.replace(/^(\d+)\.(\d+)\.(\d+)-m(\d+)-rc\.(\d+)$/,(_,a,b,c,m,n)=>`${a}.${b}.${Number(c)+1}-m${m}-rc.${Number(n)+1}`), sha256 = "a".repeat(64);
const nativeCalls = [], nativeListeners = new Map();
let checkCount=0, prepareCount=0;
let selected = {path: "/home/deck/Downloads/Rime.tar.gz", realpath: "/home/deck/Downloads/Rime.tar.gz"};
globalThis.window = new EventTarget();
Object.assign(globalThis.window, {
  DeckyBackend: {
    async call(...args) { nativeCalls.push(args); },
    addEventListener(event, fn) { if (!nativeListeners.has(event)) nativeListeners.set(event,new Set()); nativeListeners.get(event).add(fn); },
    removeEventListener(event, fn) { nativeListeners.get(event)?.delete(fn); },
  },
  __DECKY_SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED_deckyLoaderAPIInit: {
    connect(version, name) {
      connected.push([version, name]);
      return { _version: version, async openFilePicker(...args) {
        pickerCalls.push(args);
        if (!selected) throw new Error("cancelled");
        return selected;
      }, callable(method) {
        assert.ok(["export_diagnostics", "ime_open", "ime_cancel", "ime_action", "ime_close", "runtime_info", "runtime_install", "ime_purge_idle", "update_check", "update_prepare", "credential_begin", "credential_save", "credential_remove", "resource_info", "resource_check", "resource_start", "resource_remove","pad_start","pad_poll","pad_close"].includes(method));
        if (method === "update_check") return async()=>{checkCount++;return {status:updateStatus,current,version,sha256,notes:"测试更新",size:12345,preview:true}};
        if (method === "update_prepare") return async()=>{prepareCount++;return {status:"ready",path:`/tmp/${sha256}.zip`,version,sha256}};
        if (method === "ime_purge_idle") return async () => ({status:"closed"});
        if (method === "runtime_info") return async () => ({status: runtimeStatus, start: "/home/deck", directory: "/data/t9-runtime"});
        if (method === "runtime_install") return async path => {
          installed.push(path);
          return {status: "installed"};
        };
        return () => { throw new Error("unexpected background export"); };
      } };
    },
  },
});
const jsx = (type, props) => ({ type, props });
globalThis.SP_JSX = { jsx, jsxs: jsx };
globalThis.SP_REACT = {
  useState: value => [value, update => updates.push(update)],
  useRef: value => ({current:value}),
  useEffect: () => {},
  useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
};
globalThis.DFL = { PanelSection: "section", PanelSectionRow: "row", ButtonItem: "button", ToggleField: "toggle", SliderField: "slider" };
const { default: factory } = await import("../dist/index.js");
assert.equal(typeof factory, "function");
const plugin = factory();
assert.equal(plugin.name, "DeckFloat Keyboard M0");
assert.equal(typeof plugin.content.type, "function");
assert.equal(typeof plugin.onDismount, "function");
const content = plugin.content.type();
function find(node, label) {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) { for (const child of node) { const match=find(child,label); if(match)return match; } return undefined; }
  if (node.props?.children === label && typeof node.props?.onClick === "function") return node;
  const children = node.props?.children;
  for (const child of Array.isArray(children) ? children : [children]) { const match = find(child, label); if (match) return match; }
}
for(const label of ["从文件安装中文语言包","检查语言包更新","检查更新","恢复默认布局"]) assert.equal(find(content,label)?.props.layout,"below",label);
const install = find(content, "从文件安装中文语言包").props.onClick;
await install();
assert.deepEqual(pickerCalls[0], [0, "/home/deck", true, true, undefined, ["gz", "tar"], false, false]);
assert.deepEqual(installed, [selected.realpath]);
assert.ok(updates.includes("已安装，请重新唤起九键"));
selected = {path: "/home/deck/Downloads/unrelated.gz"};
await install();
assert.equal(installed.length, 1);
assert.ok(updates.includes("请选择 .tar.gz 运行时归档（支持浏览器追加 .tar）"));
selected = undefined;
await install();
assert.ok(updates.includes("未选择语言包文件"));
runtimeStatus = "installed";
await install();
assert.equal(pickerCalls.length, 3);
assert.ok(updates.includes("中文语言包已安装，可使用九宫格"));
runtimeStatus = "incomplete";
await install();
assert.equal(pickerCalls.length, 3);
assert.ok(updates.includes("语言包文件不完整，现有目录已保留 · /data/t9-runtime"));
const render=()=>plugin.content.type();
assert.ok(JSON.stringify(render()).includes(current));
const button = label => find(render(),label)?.props.onClick;
const checkButton=button("检查更新");
assert.equal(typeof checkButton,"function");
await Promise.all([checkButton(),checkButton()]);
assert.equal(checkCount,1); assert.match(JSON.stringify(render()),/测试更新/);
const download=button("下载并安装");
await Promise.all([download(),download()]);
assert.equal(prepareCount,1); assert.equal(nativeCalls.length,1); assert.equal(button("下载并安装"),undefined);
button("已关闭确认窗口，返回更新")();
assert.ok(button("下载并安装")); button("暂不更新")();assert.equal(button("下载并安装"),undefined);
updateStatus="auth"; await button("检查更新")();assert.match(JSON.stringify(render()),/Fine-grained token/);
updateStatus="pending";await button("检查更新")();assert.match(JSON.stringify(render()),/安装包尚未准备完成/);assert.equal(button("下载并安装"),undefined);
const englishButton=button("English");assert.equal(typeof englishButton,"function");englishButton();assert.ok(button("Check for updates"));assert.match(JSON.stringify(render()),/Language & input/);assert.ok(!/[\u4e00-\u9fff]/.test(JSON.stringify(render())));assert.ok(!button("从文件安装中文语言包"));const zh=button("Chinese (Simplified)");assert.equal(typeof zh,"function");zh();assert.ok(button("检查更新"));
const replacement = factory();
plugin.onDismount();
assert.equal(typeof globalThis.window[Symbol.for("deckfloat.m0.active")], "function");
replacement.onDismount();
assert.equal(globalThis.window[Symbol.for("deckfloat.m0.active")], undefined);
assert.ok([...nativeListeners.values()].every(x=>x.size===0));
assert.deepEqual(connected, [[2, "DeckFloat Keyboard M0"]]);
console.log("PASS Decky bundle load / dismount / offline install picker flow");
