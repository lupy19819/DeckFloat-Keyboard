import assert from "node:assert/strict";

const connected = [];
const pickerCalls = [];
const installed = [];
const updates = [];
let runtimeStatus = "missing";
let selected = {path: "/home/deck/Downloads/Rime.tar.gz", realpath: "/home/deck/Downloads/Rime.tar.gz"};
globalThis.window = new EventTarget();
Object.assign(globalThis.window, {
  __DECKY_SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED_deckyLoaderAPIInit: {
    connect(version, name) {
      connected.push([version, name]);
      return { _version: version, async openFilePicker(...args) {
        pickerCalls.push(args);
        if (!selected) throw new Error("cancelled");
        return selected;
      }, callable(method) {
        assert.ok(["export_diagnostics", "ime_open", "ime_cancel", "ime_action", "ime_close", "runtime_info", "runtime_install", "ime_purge_idle", "update_check", "update_prepare"].includes(method));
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
  useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
};
globalThis.DFL = { PanelSection: "section", PanelSectionRow: "row", ButtonItem: "button", ToggleField: "toggle" };
const { default: factory } = await import("../dist/index.js");
assert.equal(typeof factory, "function");
const plugin = factory();
assert.equal(plugin.name, "DeckFloat Keyboard M0");
assert.equal(typeof plugin.content.type, "function");
assert.equal(typeof plugin.onDismount, "function");
const content = plugin.content.type();
const install = content.props.children.find(row => row?.props?.children?.props?.children === "安装离线九键运行时")
  .props.children.props.onClick;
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
assert.ok(updates.includes("未选择运行时文件"));
runtimeStatus = "installed";
await install();
assert.equal(pickerCalls.length, 3);
assert.ok(updates.includes("已有运行时，可在九键布局中使用"));
runtimeStatus = "incomplete";
await install();
assert.equal(pickerCalls.length, 3);
assert.ok(updates.includes("运行时缺少必要文件，现有目录已保留 · /data/t9-runtime"));
const replacement = factory();
plugin.onDismount();
assert.equal(typeof globalThis.window[Symbol.for("deckfloat.m0.active")], "function");
replacement.onDismount();
assert.equal(globalThis.window[Symbol.for("deckfloat.m0.active")], undefined);
assert.deepEqual(connected, [[2, "DeckFloat Keyboard M0"]]);
console.log("PASS Decky bundle load / dismount / offline install picker flow");
