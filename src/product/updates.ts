import { currentVersion } from "./version.ts";
export type UpdateOffer = { status: string; current: string; version?: string; sha256?: string; notes?: string; size?: number; preview?: boolean };
export type PreparedUpdate = { status: string; path?: string; sha256?: string; version?: string };
type Loader = {
  call?: (route: string, ...args: unknown[]) => Promise<unknown>;
  addEventListener?: (event: string, listener: (...args: unknown[]) => void) => unknown;
  removeEventListener?: (event: string, listener: (...args: unknown[]) => void) => void;
};
const name = "DeckFloat Keyboard M0";
const loaderOf = (host: unknown) => (host as { DeckyBackend?: Loader }).DeckyBackend;
export async function requestInstall(host: unknown, offer: UpdateOffer, result: PreparedUpdate) {
  const loader = loaderOf(host);
  if (offer.status !== "available" || result.status !== "ready" || !result.path?.startsWith("/") || !/^[a-f0-9]{64}$/.test(result.sha256 ?? "") || result.sha256 !== offer.sha256 || result.version !== offer.version || !result.path.endsWith("/" + result.sha256 + ".zip") || typeof loader?.call !== "function") return false;
  await loader.call("utilities/install_plugin", "file://" + result.path, name, result.version, result.sha256, 2);
  return true;
}
export type Phase = "idle" | "checking" | "available" | "preparing" | "confirmation" | "installing" | "verify" | "error" | "current" | "pending" | "auth";
type Snapshot = { phase: Phase; offer: UpdateOffer | null; message: string };
const messages: Record<string, string> = {
  current: "已是最新可用版本。",
  pending: "发现新版，但安装包尚未准备完成。当前版本不受影响，请稍后重新检查。",
  auth: "无法读取私有仓库。请检查本地只读令牌是否已配置或过期。",
  rate: "GitHub 请求次数暂时受限，请稍后重试。",
  network: "无法连接 GitHub，请检查网络后重试。",
  checksum: "安装包校验失败，未请求安装。可重试或重新检查更新。",
  invalid: "安装包无效，未请求安装。请重新检查更新。",
  unavailable: "当前环境无法准备安装包。可使用 Decky 的本地 ZIP 安装。",
  busy: "已有下载任务，请稍后重试。",
};
export function createUpdateFlow(host: unknown, check: () => Promise<UpdateOffer>, prepare: (version: string, digest: string) => Promise<PreparedUpdate>) {
  let state: Snapshot = { phase: "idle", offer: null, message: "" };
  const phaseNow = (): Phase => state.phase;
  let stopped = false;
  let busy = false;
  const listeners = new Set<() => void>();
  const loader = loaderOf(host);
  function set(phase: Phase, message: string, offer = state.offer) {
    if (stopped) return;
    state = { phase, message, offer };
    listeners.forEach(fn => fn());
  }
  const onStart = (plugin: unknown) => {
    if (plugin === name && (state.phase === "confirmation" || state.phase === "preparing" || state.phase === "verify")) set("installing", "Decky 正在安装，请勿关闭 Steam 或重复操作。");
  };
  const onFinish = (plugin: unknown) => {
    if (plugin === name && state.phase === "installing") set("verify", "安装流程已结束。请重新打开插件核对版本；若版本未变化，请使用本地 ZIP 恢复。");
  };
  const observing = typeof loader?.addEventListener === "function" && typeof loader?.removeEventListener === "function";
  if (observing) {
    loader!.addEventListener!("loader/plugin_download_start", onStart);
    loader!.addEventListener!("loader/plugin_download_finish", onFinish);
  }
  return {
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    getSnapshot: () => state,
    async check() {
      if (stopped || busy || ["confirmation", "installing", "verify"].includes(state.phase)) return;
      busy = true;
      set("checking", "正在检查更新…");
      try {
        const result = await check();
        if (result.current !== currentVersion) { set("error", "前后端版本不一致，请重新加载 Decky。", null); return; }
        if (result.status === "available" && result.version && result.sha256) set("available", "发现新版本", result);
        else {
          const phase = ["current", "pending", "auth"].includes(result.status) ? result.status as Phase : "error";
          set(phase, messages[result.status] ?? "无法检查更新，请重试。", result.status === "pending" ? result : null);
        }
      } catch { set("error", "更新服务不可用，请重试。", null); }
      finally { busy = false; }
    },
    async install() {
      const offer = state.offer;
      if (stopped || busy || state.phase !== "available" || !offer?.version || !offer.sha256) return;
      if (!observing || typeof loader?.call !== "function") { set("available", "此 Decky 版本不支持在线安装，请使用本地 ZIP。"); return; }
      busy = true;
      set("preparing", "正在下载并校验安装包…");
      let requested = false;
      try {
        const result = await prepare(offer.version, offer.sha256);
        if (stopped) return;
        if (result.status === "changed" || result.status === "pending" || result.status === "auth") { set("error", "发布信息或授权已变化，请重新检查更新。", null); return; }
        if (result.status !== "ready") { set("available", messages[result.status] ?? "下载未完成，可重试。"); return; }
        // Set the state before issuing the route: the native dialog/event can arrive before its RPC reply.
        set("confirmation", "请在 Decky 确认窗口中完成安装。取消后可返回此页。");
        requested = true;
        if (!(await requestInstall(host, offer, result)) && phaseNow() === "confirmation") set("available", "安装接口不可用或安装包信息不一致。");
      } catch {
        if (!stopped && phaseNow() !== "installing" && phaseNow() !== "verify") {
          if (requested) set("verify", "无法确认 Decky 是否收到安装请求。请先检查安装窗口及当前版本，不要重复安装。");
          else set("available", "下载未完成，可重试。");
        }
      } finally { busy = false; }
    },
    returnFromDialog() {
      // Decky has no public cancellation event. The user explicitly confirms the native dialog is closed.
      if (!stopped && !busy && state.phase === "confirmation") set("available", "已返回更新页面，可重新安装或暂不更新。");
    },
    recover() {
      // Never claim success from a loader event. Require the user to return after the native dialog closes.
      if (!stopped && !busy && state.phase === "verify") set("idle", "请重新检查当前版本。若插件无法加载，请从 Releases 恢复旧版 ZIP。", null);
    },
    dismiss() {
      if (!stopped && !busy && !["confirmation", "installing", "verify"].includes(state.phase)) set("idle", "", null);
    },
    stop() {
      stopped = true; listeners.clear();
      if (observing) {
        loader!.removeEventListener!("loader/plugin_download_start", onStart);
        loader!.removeEventListener!("loader/plugin_download_finish", onFinish);
      }
    }
  };
}
