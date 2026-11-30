import { callable, definePlugin, openFilePicker } from "@decky/api";
import { ButtonItem, findModule, PanelSection, PanelSectionRow, ToggleField } from "@decky/ui";
import { defaults, loadSettings, saveSettings } from "./product/settings.ts";
import type { Frame, Settings } from "./product/settings.ts";
import { chinesePack, packForLayout } from "./product/languages.ts";
import type { Ime } from "./product/t9.ts";
import { useState, useSyncExternalStore } from "react";
import { createProbes } from "./adapters/steam/probes.ts";
import type { Probe } from "./adapters/steam/probes.ts";
import type { SteamHost } from "./adapters/steam/contract.ts";

const labels: Record<Probe, string> = {
  geometry: "A · 移动与缩放",
  routing: "B · 触摸与焦点计数",
  unicode: "C · 固定 Unicode 提交",
  presentation: "D · 网页背景与占位试验",
  logging: "采集本地诊断",

};

export default definePlugin(() => {
  const instanceKey = Symbol.for("deckfloat.m0.active");
  const host = window as unknown as SteamHost & { [key: symbol]: (() => void) | undefined };
  host[instanceKey]?.();
  const controller = createProbes(host, (names) => findModule((value: unknown) => {
    if (!value || typeof value !== "object") return false;
    const fields = value as Record<string, unknown>;
    return names.every(name => typeof fields[name] === "string");
  }));
  host[instanceKey] = controller.stop;
  const exportDiagnostics = callable<[ReturnType<typeof controller.getDiagnostics>], { status: string }>("export_diagnostics");
  const runtimeInfo = callable<[string], { status: string; directory: string; start?: string }>("runtime_info");
  const runtimeInstall = callable<[string, string], { status: string }>("runtime_install");
  const ime: Ime = {
    open: callable("ime_open"), cancel: callable("ime_cancel"), action: callable("ime_action"), close: callable("ime_close"), purgeIdle: callable("ime_purge_idle"),
  };
  const storage = {
    getItem: (key: string) => host.localStorage.getItem(key),
    setItem: (key: string, value: string) => host.localStorage.setItem(key, value),
  };
  let settings = loadSettings(storage);
  let editing = false;
  let options: Record<Probe, boolean> = { geometry: false, routing: false, unicode: false, presentation: false, logging: false };

  function refresh() {
    controller.configure(options, {
      settings, editing, ime,
      save(frame: Frame) {
        settings = { ...settings, [settings.layout]: frame };
        saveSettings(storage, settings);
      },
      useNative() { updateSettings({ layout: "native" }); },
    });
  }
  function updateSettings(patch: Partial<Settings>) {
    settings = { ...settings, ...patch };
    if (patch.layout !== undefined || patch.packId !== undefined) {
      settings.packId = packForLayout(settings.layout, patch.packId).id;
    }
    saveSettings(storage, settings);
    refresh();
  }
  refresh();

  function Content() {
    const [enabled, setEnabled] = useState(options);
    const [, rerenderSettings] = useState(0);
    const change = (patch: Partial<Settings>) => {
      updateSettings(patch);
      rerenderSettings(value => value + 1);
    };
    const [showTools, setShowTools] = useState(false);
    const [exportStatus, setExportStatus] = useState("");
    const [runtimeMessage, setRuntimeMessage] = useState("");
    const [runtimeBusy, setRuntimeBusy] = useState(false);
    async function install() {
      setRuntimeBusy(true);
      try {
        const info = await runtimeInfo(chinesePack.id);
        if (info.status === "installed") {
          setRuntimeMessage("已有运行时，可在九键布局中使用");
          return;
        }
        if (info.status !== "missing" || !info.start) {
          const label = info.status === "incomplete" ? "运行时缺少必要文件，现有目录已保留" :
            info.status === "permissions" ? "运行时缺少执行权限" : "当前环境无法安装运行时";
          setRuntimeMessage(info.directory ? label + " · " + info.directory : label);
          return;
        }
        if (typeof openFilePicker !== "function") {
          setRuntimeMessage("Decky 文件选择器不可用，请按说明复制运行时");
          return;
        }
        // Match Decky's own ZIP picker so folders remain navigable and the filter crosses RPC as data.
        const file = await openFilePicker(0, info.start, true, true, undefined, ["gz", "tar"], false, false)
          .catch(() => undefined);
        if (!file) {
          setRuntimeMessage("未选择运行时文件");
          return;
        }
        const path = file.realpath || file.path;
        if (!path || !/\.tar\.gz(?:\.tar)?$/i.test(path)) {
          setRuntimeMessage("请选择 .tar.gz 运行时归档（支持浏览器追加 .tar）");
          return;
        }
        setRuntimeMessage("正在校验和安装离线运行时");
        const result = await runtimeInstall(path, chinesePack.id);
        const messages: Record<string, string> = {
          installed: "已安装，请重新唤起九键",
          checksum: "归档校验不符，请选择本版本随包运行时",
          exists: "现有运行时已保留",
          file: "无法读取所选归档",
          invalid: "运行时文件不完整或目标目录不可写",
          incomplete: "目录已有部分文件，请按安装说明检查",
          permissions: "运行时缺少执行权限，请按安装说明检查",
        };
        setRuntimeMessage(messages[result.status] ?? "运行时安装不可用");
      } catch {
        setRuntimeMessage("安装器不可用，请按说明手动复制运行时");
      } finally {
        setRuntimeBusy(false);
      }
    }
    const report = useSyncExternalStore(controller.subscribe, controller.getReport);
    return (
      <PanelSection title="DeckFloat Keyboard">
        <PanelSectionRow>
          <ToggleField label="启用 DeckFloat 键盘" checked={settings.enabled} onChange={value => change({ enabled: value })} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField label="使用中文九键" checked={settings.layout === "t9"} disabled={!settings.enabled}
            onChange={value => change({ layout: value ? "t9" : "native" })} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField label="编辑位置及尺寸" checked={editing} disabled={!settings.enabled} onChange={value => {
            editing = value;
            refresh();
            rerenderSettings(count => count + 1);
          }} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem onClick={() => change({ native: { ...defaults.native }, t9: { ...defaults.t9 } })}>恢复默认布局</ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <div>语言方案：{packForLayout(settings.layout, settings.packId).label}</div>
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem disabled={runtimeBusy} onClick={install}>安装离线九键运行时</ButtonItem>
        </PanelSectionRow>
        {runtimeMessage && <PanelSectionRow><div>{runtimeMessage}</div></PanelSectionRow>}
        <PanelSectionRow>
          <ToggleField label="本地词频学习" checked={settings.learning} disabled={!settings.enabled || settings.layout !== "t9"}
            onChange={value => change({ learning: value })} />
        </PanelSectionRow>
        <PanelSectionRow><div>{report.product}</div></PanelSectionRow>
        <PanelSectionRow><ToggleField label="内部诊断" checked={showTools} onChange={setShowTools} /></PanelSectionRow>
        {showTools && <>
        {(Object.keys(labels) as Probe[]).map((probe) => (
          <PanelSectionRow key={probe}>
            <ToggleField label={labels[probe]} checked={enabled[probe]} onChange={(value) => {
              options = { ...options, [probe]: value };
              refresh();
              setEnabled(options);
            }} />
          </PanelSectionRow>
        ))}
        <PanelSectionRow>
          <div>
            <div>{report.session}</div>
            <div>A · {report.geometry}</div>
            <div>B · {report.routing}</div>
            <div>C · {report.unicode}</div>
            <div>D · {report.presentation}</div>
          </div>
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={async () => {
            const diagnostics = controller.getDiagnostics();
            if (!diagnostics.rows.length) {
              setExportStatus("请先开启诊断");
              return;
            }
            try {
              const result = await exportDiagnostics(diagnostics);
              setExportStatus(result?.status === "saved" ? "已保存到插件 data 目录的 diagnostics.json" : "导出失败");
            } catch {
              setExportStatus("导出失败");
            }
          }}>导出诊断 JSON</ButtonItem>
        </PanelSectionRow>
        {exportStatus && <PanelSectionRow><div>{exportStatus}</div></PanelSectionRow>}
        </>}
      </PanelSection>
    );
  }

  return {
    name: "DeckFloat Keyboard M0",
    titleView: <div>DeckFloat Keyboard</div>,
    content: <Content />,
    icon: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <path d="M6 10h2m2 0h2m2 0h2m2 0h1M7 14h10" />
    </svg>,
    onDismount() {
      controller.stop();
      if (host[instanceKey] === controller.stop) delete host[instanceKey];
    },
  };
});
