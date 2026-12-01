import { callable, definePlugin, openFilePicker } from "@decky/api";
import { ButtonItem, findModule, PanelSection, PanelSectionRow, SliderField, ToggleField } from "@decky/ui";
import { translator,releaseNotes } from "./product/i18n.ts";
import { createUpdateFlow } from "./product/updates.ts";
import { importCredential } from "./product/credentials.ts";
import { observeCredentialField, pasteCredentialField, validCredential } from "./product/credential-entry.ts";
import type { Challenge, CredentialResult } from "./product/credentials.ts";
import { currentVersion } from "./product/version.ts";
import type { UpdateOffer, PreparedUpdate } from "./product/updates.ts";
import { defaults, defaultOpacity, loadSettings, saveSettings } from "./product/settings.ts";
import type { Frame, Settings } from "./product/settings.ts";
import { chinesePack, packForLayout } from "./product/languages.ts";
import type { Ime } from "./product/t9.ts";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties } from "react";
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
  // Instance cleanup includes the loader event subscriptions.
  const exportDiagnostics = callable<[ReturnType<typeof controller.getDiagnostics>], { status: string }>("export_diagnostics");
  const runtimeInfo = callable<[string], { status: string; directory: string; start?: string }>("runtime_info");
  const runtimeInstall = callable<[string, string], { status: string }>("runtime_install");
  const updateCheck = callable<[], UpdateOffer>("update_check");
  const updatePrepare = callable<[string, string], PreparedUpdate>("update_prepare");
  const updateFlow = createUpdateFlow(host, updateCheck, updatePrepare);
  type ResourceLocal = {local:string;version?:number|null;legacy?:boolean;phase:string;busy?:boolean;received?:number;total?:number};
  type ResourceOffer = {status:string;version?:number;sha256?:string;size?:number};
  const resourceInfo = callable<[string], ResourceLocal>("resource_info");
  const resourceCheck = callable<[string], ResourceOffer>("resource_check");
  const resourceStart = callable<[string,number,string], {status:string}>("resource_start");
  const resourceRemove = callable<[string], {status:string}>("resource_remove");
  const credentialBegin = callable<[], Challenge>("credential_begin");
  const credentialSave = callable<[string,string], CredentialResult>("credential_save");
  const credentialRemove = callable<[], CredentialResult>("credential_remove");
  let credentialBusy = false;
  const stop = () => { updateFlow.stop(); controller.stop(); };
  host[instanceKey] = stop;
  const ime: Ime = {
    open: callable("ime_open"), cancel: callable("ime_cancel"), action: callable("ime_action"), close: callable("ime_close"), purgeIdle: callable("ime_purge_idle"),
  };
  const storage = {
    getItem: (key: string) => host.localStorage.getItem(key),
    setItem: (key: string, value: string) => host.localStorage.setItem(key, value),
  };
  let settings = loadSettings(storage);
  let editing = false;
  const editingListeners=new Set<()=>void>();
  function setEditing(value:boolean){if(editing===value)return;editing=value;refresh();for(const fn of editingListeners)fn();}
  const subscribeEditing=(fn:()=>void)=>{editingListeners.add(fn);return()=>{editingListeners.delete(fn);};};
  const getEditing=()=>editing;
  let credentialEntryActive = false;
  let options: Record<Probe, boolean> = { geometry: false, routing: false, unicode: false, presentation: false, logging: false };

  function refresh() {
    controller.configure(options, {
      settings: credentialEntryActive ? { ...settings, enabled: false } : settings, editing, ime,
      linuxPad: {start: token=>callable<[string],import("./product/linux-pad.ts").LinuxPadReply>("pad_start")(token),poll:token=>callable<[string],import("./product/linux-pad.ts").LinuxPadReply>("pad_poll")(token),close:token=>callable<[string],unknown>("pad_close")(token)},
      save(frame: Frame) {
        settings = { ...settings, [settings.layout]: frame };
        saveSettings(storage, settings);
      },
      useNative() { updateSettings({ layout: "native", interaction: "touch" }); },
      useTouch() { updateSettings({ layout: "t9", interaction: "touch" }); },
      setEditing,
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
    const tr=translator(settings.locale),englishProfile=settings.locale==="en";
    const [enabled, setEnabled] = useState(options);
    const [, rerenderSettings] = useState(0);
    const editingMode=useSyncExternalStore(subscribeEditing,getEditing);
    const change = (patch: Partial<Settings>) => {
      updateSettings(patch);
      rerenderSettings(value => value + 1);
    };
    const [showTools, setShowTools] = useState(false);
    const [exportStatus, setExportStatus] = useState("");
    const [runtimeMessage, setRuntimeMessage] = useState("");
    const [runtimeBusy, setRuntimeBusy] = useState(false);
    const [resource, setResource] = useState<ResourceLocal>({local:"loading",phase:"idle"});
    const [resourceOffer, setResourceOffer] = useState<ResourceOffer|null>(null);
    const [resourceChecking, setResourceChecking] = useState(false);
    const [resourceMessage, setResourceMessage] = useState("");
    const [confirmRemove, setConfirmRemove] = useState(false);
    const resourceClick = useRef(false);
    const [showLegacyAuth, setShowLegacyAuth] = useState(false);
    useEffect(() => {
      let alive = true;
      let pending = false;
      const poll = async () => {
        if (pending) return;
        pending = true;
        try { const r = await resourceInfo(chinesePack.id); if (alive) setResource(r); }
        catch { if (alive) setResource({local:"unavailable",phase:"idle"}); }
        finally { pending = false; }
      };
      void poll();
      const timer = host.setInterval(poll, 1200);
      return () => { alive = false; host.clearInterval(timer); };
    }, []);
    const resourceLabels: Record<string,string> = {
      loading:tr("正在读取"),installed:tr("已安装"),missing:tr("未安装"),incomplete:tr("文件不完整"),permissions:tr("缺少权限"),
      unavailable:tr("当前环境不可用"),unpublished:tr("资源尚未发布到 GitHub"),network:tr("连接 GitHub 失败"),
      net_cert:tr("证书验证失败"),net_tls:tr("TLS 握手失败"),net_dns:tr("DNS 解析失败"),net_connect:tr("连接失败"),
      net_timeout:tr("下载超时"),rate:tr("GitHub 请求限流"),checksum:tr("资源校验失败，未替换旧包"),
      invalid:tr("资源处理失败"),active:tr("请关闭正在使用的键盘后重试"),busy:tr("已有操作进行中"),changed:tr("远程版本变化，请重新检查"),
      backup:tr("检测到待恢复的旧资源备份"),installed_backup:tr("已安装，旧包备份保留"),removed:tr("已卸载，保留个人词频"),
      checking:tr("正在确认资源版本"),downloading:tr("正在下载"),installing:tr("正在验证与安装"),cancelled:tr("操作已取消"),
    };
    const labelResource = (s:string) => resourceLabels[s] ?? tr("操作未完成");
    async function checkResources() {
      if (resourceClick.current || resource.busy || runtimeBusy) return;
      resourceClick.current = true; setResourceChecking(true); setResourceMessage("");
      try { const result=await resourceCheck(chinesePack.id); setResourceOffer(result);
        if (result.status !== "available") setResourceMessage(labelResource(result.status)); }
      catch { setResourceMessage(tr("检查资源失败")); }
      finally { resourceClick.current=false; setResourceChecking(false); }
    }
    async function installResource() {
      if (resourceClick.current || resource.busy || runtimeBusy || !resourceOffer?.version || !resourceOffer.sha256) return;
      resourceClick.current=true; setResourceChecking(true); setResourceMessage("");
      try {
        const r=await resourceStart(chinesePack.id,resourceOffer.version,resourceOffer.sha256);
        if (r.status === "started") setResource({...resource,busy:true,phase:"checking"});
        else setResourceMessage(labelResource(r.status));
      } catch { setResourceMessage(tr("启动下载失败")); }
      finally {resourceClick.current=false;setResourceChecking(false);}
    }
    async function uninstallResource() {
      if (resourceClick.current || resource.busy || runtimeBusy) return;
      if (!confirmRemove) {setConfirmRemove(true);return;}
      resourceClick.current=true;setResourceChecking(true);setConfirmRemove(false);
      try {
        const r=await resourceRemove(chinesePack.id);
        if (r.status==="removed" || r.status==="missing") {
          change({layout:"native"});
          setResource({...resource,local:"missing",legacy:false,version:null,phase:"removed"});
        }
        setResourceMessage(labelResource(r.status));
      } catch {setResourceMessage(tr("卸载失败"));}
      finally {resourceClick.current=false;setResourceChecking(false);}
    }
    const [showUpdateHelp, setShowUpdateHelp] = useState(false);
    const [showCredential, setShowCredential] = useState(false);
    const [credentialMessage, setCredentialMessage] = useState("");
    const [savingCredential, setSavingCredential] = useState(false);
    const credentialField = useRef<HTMLInputElement>(null);
    const pasteBusy = useRef(false);
    const [entryState, setEntryState] = useState<"empty" | "invalid" | "ready">("empty");
    const tokenInput = () => credentialField.current;
    useEffect(() => {
      if (!showCredential) return;
      credentialEntryActive = true;
      refresh();
      const field = tokenInput();
      const dispose = field ? observeCredentialField(field, setEntryState) : undefined;
      return () => {
        dispose?.();
        pasteBusy.current = false;
        credentialEntryActive = false;
        refresh();
      };
    }, [showCredential]);
    async function pasteToken() {
      const field = tokenInput();
      if (!field || pasteBusy.current || credentialBusy || updateBusy) return;
      pasteBusy.current = true;
      try {
        const result = await pasteCredentialField(field, () => tokenInput() === field);
        if (result === "closed") return;
        const labels = {
          ready: tr("已录入，点击验证并保存授权"),
          invalid: tr("已粘贴，但不是有效的 GitHub 只读 Token 格式"),
          empty: tr("没有收到粘贴内容，请点输入框后使用原生键盘粘贴"),
          focus: tr("输入框未取得焦点"),
          unavailable: tr("Steam 粘贴接口不可用，请使用原生键盘粘贴"),
        };
        setCredentialMessage(labels[result]);
      } finally { pasteBusy.current = false; }
    }
    async function saveCredential() {
      if (credentialBusy || updateBusy) return;
      const field = tokenInput();
      if (!field || !field.value.trim()) { setCredentialMessage("请先粘贴 GitHub 只读 Token"); return; }
      const value = field.value;
      if (!validCredential(value)) { setCredentialMessage("令牌格式不正确"); return; }
      const entryCrypto = field.ownerDocument.defaultView?.crypto ?? host.crypto;
      // Keep the masked value for an explicit retry on failure; clear on
      // successful save or unmount via the field observer.
      credentialBusy = true; setSavingCredential(true); setCredentialMessage("正在验证仓库读取权限…");
      try {
        const result = await importCredential(value, entryCrypto, credentialBegin, credentialSave);
        const labels: Record<string,string> = {
          saved:tr("授权已保存，可以检查更新"),
          format:tr("令牌格式不正确"),
          auth:tr("GitHub 拒绝访问，请核对仓库范围、有效期和 Contents 读取权限 [AUTH]"),
          rate:tr("GitHub 请求限流 [RATE]"),
          network:tr("连接 GitHub 失败，原授权未修改 [NET]"),
          net_cert:tr("GitHub HTTPS 证书验证失败，检查系统时间及网络代理 [NET-CERT]"),
          net_tls:tr("GitHub TLS 握手失败，检查网络或代理 [NET-TLS]"),
          net_dns:tr("无法解析 api.github.com [NET-DNS]"),
          net_timeout:tr("GitHub 请求超时，可切换网络后重试 [NET-TIMEOUT]"),
          net_connect:tr("无法建立 GitHub 网络连接 [NET-CONNECT]"),
          net_proxy:tr("网络代理要求身份验证 [NET-PROXY]"),
          net_http:tr("GitHub API 或网络代理返回非预期 HTTP 状态 [NET-HTTP]"),
          net_response:tr("GitHub API 响应格式异常 [NET-RESPONSE]"),
          crypto:tr("当前 Steam 界面不支持 WebCrypto [CRYPTO]"),
          environment:tr("Decky 普通用户或主目录环境异常 [ENV]"),
          openssl_missing:tr("系统 OpenSSL 不存在 [SSL-MISSING]"),
          openssl_timeout:"OpenSSL 操作超时 [SSL-TIME]",
          openssl_keygen:tr("系统 OpenSSL 无法生成密钥 [SSL-KEY]"),
          begin_rpc:tr("后端密钥请求失败 [RPC-BEGIN]"),
          begin_response:tr("后端密钥返回异常 [KEY-RESPONSE]"),
          encrypt:tr("前端 RSA 加密失败 [ENCRYPT]"),
          decrypt:tr("后端 RSA 解密失败 [DECRYPT]"),
          permissions:tr("本地授权目录权限不正确 [PERM]"),
          storage:tr("本地授权写入失败 [STORAGE]"),
          expired:tr("本次加密会话已过期，可重试 [EXPIRED]"),
          save_rpc:tr("后端保存请求未确认，请先检查更新 [RPC-SAVE]"),
          save_response:tr("后端保存结果无法确认，请先检查更新 [SAVE-RESPONSE]"),
        };
        setCredentialMessage(labels[result.status] ?? tr("授权结果无法确认 [UNKNOWN]"));
        if (result.status === "saved") {
          if (tokenInput() === field) field.value = "";
          setEntryState("empty");
          setShowCredential(false);
          await updateFlow.check();
        }
      } finally { credentialBusy=false; setSavingCredential(false); }
    }
    async function removeCredential() {
      if (credentialBusy || updateBusy) return;
      credentialBusy=true; setSavingCredential(true);
      try { const r=await credentialRemove(); setCredentialMessage(r.status==="removed"?tr("已移除本地授权"):tr("无法移除授权")); if(r.status==="removed") { updateFlow.dismiss(); setShowCredential(false); } }
      catch { setCredentialMessage("无法移除授权"); }
      finally { credentialBusy=false; setSavingCredential(false); }
    }
    const update = useSyncExternalStore(updateFlow.subscribe, updateFlow.getSnapshot);
    const offer = update.offer;
    const updateBusy = ["checking", "preparing", "confirmation", "installing", "verify"].includes(update.phase);
    async function install() {
      setRuntimeBusy(true);
      try {
        const info = await runtimeInfo(chinesePack.id);
        if (info.status === "installed") {
          setRuntimeMessage(tr("中文语言包已安装，可使用九宫格"));
          return;
        }
        if (info.status !== "missing" || !info.start) {
          const label = info.status === "incomplete" ? tr("语言包文件不完整，现有目录已保留") :
            info.status === "permissions" ? tr("运行时缺少执行权限") : tr("当前环境无法安装中文语言包");
          setRuntimeMessage(info.directory ? label + " · " + info.directory : label);
          return;
        }
        if (typeof openFilePicker !== "function") {
          setRuntimeMessage(tr("Decky 文件选择器不可用，请按说明复制运行时"));
          return;
        }
        // Match Decky's own ZIP picker so folders remain navigable and the filter crosses RPC as data.
        const file = await openFilePicker(0, info.start, true, true, undefined, ["gz", "tar"], false, false)
          .catch(() => undefined);
        if (!file) {
          setRuntimeMessage(tr("未选择语言包文件"));
          return;
        }
        const path = file.realpath || file.path;
        if (!path || !/\.tar\.gz(?:\.tar)?$/i.test(path)) {
          setRuntimeMessage(tr("请选择 .tar.gz 运行时归档（支持浏览器追加 .tar）"));
          return;
        }
        setRuntimeMessage(tr("正在校验并安装中文语言包…"));
        const result = await runtimeInstall(path, chinesePack.id);
        const messages: Record<string, string> = {
          installed: tr("已安装，请重新唤起九键"),
          checksum: tr("归档校验不符，请选择本版本随包运行时"),
          exists: tr("现有运行时已保留"),
          file: tr("无法读取所选归档"),
          invalid: tr("运行时文件不完整或目标目录不可写"),
          incomplete: tr("目录已有部分文件，请按安装说明检查"),
          permissions: tr("运行时缺少执行权限，请按安装说明检查"),
        };
        setRuntimeMessage(messages[result.status] ?? tr("运行时安装不可用"));
      } catch {
        setRuntimeMessage(tr("安装器不可用，请按说明手动复制运行时"));
      } finally {
        setRuntimeBusy(false);
      }
    }
    const report = useSyncExternalStore(controller.subscribe, controller.getReport);
    return (
      <>
      <PanelSection title="DeckFloat Keyboard">
        <PanelSectionRow><div>{tr("当前版本：")}{currentVersion}{currentVersion.includes("-") ? tr("（测试版）") : ""}</div></PanelSectionRow>
        <PanelSectionRow>
          <ToggleField label={tr("启用 DeckFloat 键盘")} checked={settings.enabled} onChange={value => change({ enabled: value })} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" disabled={!settings.enabled} onClick={() => change({layout:"native",interaction:"touch"})}>{settings.layout==="native"?"✓ ":""}{tr("Steam 原生键盘")}</ButtonItem>
          <ButtonItem layout="below" disabled={!settings.enabled} onClick={() => change({layout:"t9",interaction:"touch"})}>{settings.layout==="t9"&&settings.interaction!=="controller"?"✓ ":""}{tr("DeckFloat 九宫格")}</ButtonItem>
          <ButtonItem layout="below" disabled={!settings.enabled} onClick={() => change({layout:"t9",interaction:"controller"})}>{settings.layout==="t9"&&settings.interaction==="controller"?"✓ ":""}{tr("手柄原生输入（实验）")}</ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField label={tr("调整键盘位置与尺寸")} checked={editingMode} disabled={!settings.enabled} onChange={setEditing} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={() => change({ native: { ...defaults.native }, t9: { ...defaults.t9 } })}>{tr("恢复默认布局")}</ButtonItem>
        </PanelSectionRow>
      </PanelSection>
      <PanelSection title={tr("悬浮外观")}>
        <PanelSectionRow><SliderField label={tr("九键背景不透明度")} value={settings.opacity??defaultOpacity} min={20} max={100} step={5} showValue valueSuffix="%" onChange={value=>change({opacity:value})}/></PanelSectionRow>
        <PanelSectionRow><ToggleField label={tr("自动避让左右侧栏")} checked={settings.autoAvoid!==false} onChange={value=>change({autoAvoid:value})}/></PanelSectionRow>
        <PanelSectionRow><ToggleField label={tr("点击输入框自动唤起键盘")} description={tr("补充 Steam 界面和插件的普通文本框；游戏内部仍由游戏或快捷键唤起")} checked={settings.autoOpen!==false} onChange={value=>change({autoOpen:value})}/></PanelSectionRow>
      </PanelSection>
      <PanelSection title={tr("语言与输入")}>
        <PanelSectionRow><ButtonItem layout="below" onClick={()=>change({locale:"zh-CN"})}>{(!englishProfile?"✓ ":"")+(englishProfile?"Chinese (Simplified)":"简体中文")}</ButtonItem><ButtonItem layout="below" onClick={()=>change({locale:"en"})}>{(englishProfile?"✓ ":"")+"English"}</ButtonItem></PanelSectionRow>
        {englishProfile?<PanelSectionRow><div>English T9 and QWERTY · Built-in offline dictionary</div></PanelSectionRow>:<>
        <PanelSectionRow><div>{tr("Steam 原生语言 · 系统内置")}</div></PanelSectionRow>
        <PanelSectionRow><div style={{lineHeight:1.5}}>{tr("简体中文 · 九键拼音")}<br/>{labelResource(resource.local)}{resource.local==="installed" ? (resource.version ? tr(" · 资源 v")+resource.version : tr(" · 旧版兼容资源")) : ""}</div></PanelSectionRow>
        <PanelSectionRow><ButtonItem layout="below" disabled={resourceChecking || resource.busy || runtimeBusy} onClick={checkResources}>{tr("检查语言包更新")}</ButtonItem></PanelSectionRow>
        {resourceOffer?.status==="available" && <PanelSectionRow><div>{tr("在线资源 v")}{resourceOffer.version} · {((resourceOffer.size??0)/1048576).toFixed(1)} MB</div></PanelSectionRow>}
        {resourceOffer?.status==="available" && resourceOffer.version && (resource.local!=="installed" || resourceOffer.version>(resource.version??1)) && <PanelSectionRow><ButtonItem layout="below" disabled={resourceChecking || resource.busy || runtimeBusy || updateBusy} onClick={installResource}>{resource.local==="installed" ? tr("下载并更新中文语言包") : tr("下载并安装中文语言包")}</ButtonItem></PanelSectionRow>}
        {resourceOffer?.status==="available" && resource.local==="installed" && (resourceOffer.version??0)<=(resource.version??1) && <PanelSectionRow><div>{tr("中文语言包已是最新兼容版本")}</div></PanelSectionRow>}
        {resource.phase!=="idle" && <PanelSectionRow><div role="status">{labelResource(resource.phase)}{resource.phase==="downloading" && resource.total ? " "+Math.floor((resource.received??0)*100/resource.total)+"%" : ""}</div></PanelSectionRow>}
        {resourceMessage && <PanelSectionRow><div role="status">{resourceMessage}</div></PanelSectionRow>}
        {(resource.local==="installed" || resource.local==="incomplete" || resource.local==="permissions") && <PanelSectionRow><ButtonItem layout="below" disabled={resourceChecking || resource.busy || runtimeBusy} onClick={uninstallResource}>{confirmRemove?tr("确认卸载（保留词频）"):tr("卸载中文语言包")}</ButtonItem></PanelSectionRow>}
        {confirmRemove && <PanelSectionRow><ButtonItem layout="below" onClick={()=>setConfirmRemove(false)}>{tr("取消卸载")}</ButtonItem></PanelSectionRow>}
        <PanelSectionRow>
          <div>{tr("当前输入方案：")}{packForLayout(settings.layout, settings.packId).label}</div>
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" disabled={runtimeBusy || resource.busy || resourceChecking} onClick={install}>{tr("从文件安装中文语言包")}</ButtonItem>
        </PanelSectionRow>
        {runtimeMessage && <PanelSectionRow><div>{runtimeMessage}</div></PanelSectionRow>}
        <PanelSectionRow>
          <ToggleField label={tr("记住我的输入习惯")} checked={settings.learning} disabled={!settings.enabled || settings.layout !== "t9"}
            onChange={value => change({ learning: value })} />
        </PanelSectionRow>
        </>}
      </PanelSection>
      <PanelSection title={tr("软件更新")}>
        <PanelSectionRow><ButtonItem layout="below" disabled={updateBusy || savingCredential} onClick={updateFlow.check}>{update.phase === "checking" ? tr("正在检查…") : tr("检查更新")}</ButtonItem></PanelSectionRow>
        {update.message && <PanelSectionRow><div role="status" style={{fontSize: 14, lineHeight: 1.4}}>{tr(update.message)}</div></PanelSectionRow>}
        {offer?.version && ["available", "preparing", "confirmation", "installing", "verify", "pending"].includes(update.phase) && <>
          <PanelSectionRow><div style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:14,lineHeight:1.4}}>{tr("新版：")}{offer.version}{offer.preview ? tr("（测试版）") : ""}{offer.size ? " · " + Math.ceil(offer.size / 1024) + " KB" : ""}{"\n"}{offer.notes ? releaseNotes(settings.locale,offer.notes) : tr("此版本未提供详细更新说明。")}</div></PanelSectionRow>
          {update.phase === "available" && <>
            <PanelSectionRow><div style={{fontSize:13}}>{tr("下载校验完成后，由 Decky 弹窗确认安装。安装过程中将重新加载插件。")}</div></PanelSectionRow>
            <PanelSectionRow><ButtonItem layout="below" disabled={savingCredential} onClick={updateFlow.install}>{tr("下载并安装")}</ButtonItem></PanelSectionRow>
            <PanelSectionRow><ButtonItem layout="below" onClick={updateFlow.dismiss}>{tr("暂不更新")}</ButtonItem></PanelSectionRow>
          </>}
          {update.phase === "confirmation" && <PanelSectionRow><ButtonItem layout="below" onClick={updateFlow.returnFromDialog}>{tr("已关闭确认窗口，返回更新")}</ButtonItem></PanelSectionRow>}
        </>}
        {update.phase === "verify" && <PanelSectionRow><ButtonItem layout="below" onClick={updateFlow.recover}>{tr("安装窗口已关闭，重新检查")}</ButtonItem></PanelSectionRow>}
        <PanelSectionRow><ToggleField label={tr("高级：私有仓库授权（公开仓库不需要）")} checked={showLegacyAuth} disabled={savingCredential} onChange={value=>{setShowLegacyAuth(value);if(!value)setShowCredential(false);}}/></PanelSectionRow>
        {showLegacyAuth && <>
        <PanelSectionRow><ToggleField label={tr("配置 GitHub 只读授权")} checked={showCredential} disabled={updateBusy || savingCredential} onChange={value=>{setEntryState("empty");setShowCredential(value);setCredentialMessage("");}}/></PanelSectionRow>
        {showCredential && <>
          <PanelSectionRow><div style={{fontSize:13}}>{tr("在 GitHub 创建仅限 DeckFloat-Keyboard、Contents 只读的 Fine-grained Token。复制后在这里粘贴，不需要终端。公开仓库无需授权。")}</div></PanelSectionRow>
          <PanelSectionRow><input ref={credentialField} id="df-token-entry" type="text" aria-label={tr("GitHub 只读 Token（遮挡显示）")} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={190} style={{width:"100%",boxSizing:"border-box",padding:"10px",background:"rgba(255,255,255,.08)",color:"inherit",WebkitTextSecurity:"disc"} as CSSProperties} disabled={savingCredential}/></PanelSectionRow>
          <PanelSectionRow><div role="status" style={{fontSize:13}}>{entryState === "ready" ? tr("已录入有效格式的 Token") : entryState === "invalid" ? tr("已录入，但格式不正确") : tr("尚未录入 Token")}</div></PanelSectionRow>
          <PanelSectionRow><div style={{fontSize:13}}>{tr("授权期间使用原生键盘。点击「粘贴 Token」，或点输入框后按原生粘贴。输入框用圆点遮挡显示，但为兼容 Steam 粘贴使用普通文本控件，请避免在他人面前录入。")}</div></PanelSectionRow>
          <PanelSectionRow><ButtonItem layout="below" disabled={savingCredential || updateBusy} onClick={pasteToken}>{tr("粘贴 Token")}</ButtonItem></PanelSectionRow>
          <PanelSectionRow><ButtonItem layout="below" disabled={savingCredential || updateBusy || entryState !== "ready"} onClick={saveCredential}>{tr("验证并保存授权")}</ButtonItem></PanelSectionRow>
          <PanelSectionRow><ButtonItem layout="below" disabled={savingCredential || updateBusy} onClick={removeCredential}>{tr("移除本地授权")}</ButtonItem></PanelSectionRow>
        </>}
        {credentialMessage && <PanelSectionRow><div role="status">{tr(credentialMessage)}</div></PanelSectionRow>}
        </>}
        <PanelSectionRow><ToggleField label={tr("更新帮助与私有仓库授权")} checked={showUpdateHelp} onChange={setShowUpdateHelp}/></PanelSectionRow>
        {(showUpdateHelp || update.phase === "auth") && <PanelSectionRow><div style={{fontSize:13,lineHeight:1.5,overflowWrap:"anywhere"}}>
          {tr("私有测试仓库需要一次只读授权。请在 GitHub 创建仅限 DeckFloat-Keyboard 仓库的 Fine-grained token，Contents 权限设为 Read-only。在上方「配置 GitHub 只读授权」粘贴并保存。若当前客户端不支持安全录入，再按文档使用本地配置方式。公开仓库不需要令牌。不要在键盘界面或聊天中输入令牌。")}<br/>{tr("说明：github.com/lupy19819/DeckFloat-Keyboard/blob/develop/docs/updates.md")}<br/>{tr("若安装失败，请从 GitHub Releases 下载原版本 ZIP，通过 Decky 开发者菜单的本地 ZIP 安装恢复。")}
        </div></PanelSectionRow>}
      </PanelSection>
      <PanelSection title={tr("高级设置")}>
        <PanelSectionRow><ToggleField label={tr("内部诊断")} checked={showTools} onChange={setShowTools} /></PanelSectionRow>
        {showTools && <>
        <PanelSectionRow><div>{tr(report.product)}</div></PanelSectionRow>
        {(Object.keys(labels) as Probe[]).map((probe) => (
          <PanelSectionRow key={probe}>
            <ToggleField label={tr(labels[probe])} checked={enabled[probe]} onChange={(value) => {
              options = { ...options, [probe]: value };
              refresh();
              setEnabled(options);
            }} />
          </PanelSectionRow>
        ))}
        <PanelSectionRow>
          <div>
            <div>{tr(report.session)}</div>
            <div>A · {tr(report.geometry)}</div>
            <div>B · {tr(report.routing)}</div>
            <div>C · {tr(report.unicode)}</div>
            <div>D · {tr(report.presentation)}</div>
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
              setExportStatus(result?.status === "saved" ? tr("已保存到插件 data 目录的 diagnostics.json") : tr("导出失败"));
            } catch {
              setExportStatus("导出失败");
            }
          }}>{tr("导出诊断 JSON")}</ButtonItem>
        </PanelSectionRow>
        {exportStatus && <PanelSectionRow><div>{tr(exportStatus)}</div></PanelSectionRow>}
        </>}
      </PanelSection>
      </>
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
      stop();
      if (host[instanceKey] === stop) delete host[instanceKey];
    },
  };
});
