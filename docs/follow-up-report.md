# M0 第二轮交付

版本 `v0.0.2-m0`。当前状态为实验包和开发源码包验收，原生悬浮的关键实机链路仍开放。

## 本轮实现

- 延伸了 Keyboard Opacity、Smaller Keyboard、Valve 发行包和 Gamescope 合成/焦点源码调查。D 实验只调整已匹配的网页内联 Positioner 和背景，未变更 compositor、原生 action sets 或游戏输入。[悬浮与输入路由调查](floating-routing.md)
- 诊断可手动本地导出。Steam build、匿名会话、初始和调整后矩形、路由/焦点、文字调用状态与回退均有固定编码。新版的独立 Python 导出方法在普通用户模式工作，权限 flags 为空。[诊断格式](diagnostics.md)
- 浏览器九键测试工具独立于 Decky，保留位置及独立宽高，连接本地真实 librime session。含连续数字、候选分页/选择、空格、标点、退格、清空。会话目录是临时目录，ZIP 内只有调用源码。[复现命令](../README.md)
- 安装包和开发源码包分别生成。源码包含锁文件、构建与打包脚本、原生夹具、九键原型、C 代码和测试。两个包各有 SHA-256。

## 测试证据

| 环境 | 命令与结果 |
| --- | --- |
| Valve/Gamescope 静态源码 | `python3 scripts/audit-valve.py steam-ui.zip steam-ui-64.zip` 通过。确认 Steam build 字段、原生键盘挂载、背景、overlay composition、手柄 watchdog、IME 与文字调用。Gamescope 的目标表面选择结论来自固定源码。 |
| macOS 15.4 arm64 构建 | `pnpm install --frozen-lockfile`、`pnpm build`。TypeScript 检查及实际 Decky Rollup bundle 通过。 |
| macOS Chromium 158.0.8127.37 | `pnpm test`。5 项单元、3 档视口的浏览器触控回归、150 次总开关、bundle 冒烟与 Python 导出通过。覆盖网格重挂载、活动窗口切换、挂起/恢复事件、pagehide 异常离开、D 网页解除 260 CSS px 占位/恢复、几何异常回退和数字日志隐私。 |
| macOS 本机 Rime | `scripts/run-rime-probe.sh RIME_ICE_CHECKOUT /opt/homebrew/opt/librime`。librime 1.17.0，固定 rime-ice，stock/adapted 各四组样本以及 adapted C 连续输入协议验证。 |
| macOS 真 Rime + 浏览器 | `RIME_ICE_CHECKOUT=… LIBRIME_PREFIX=/opt/homebrew/opt/librime pnpm test:t9`。通过「你好吗」连续候选、退格至「你好」、候选翻页及点选、标点、空格提交「副本」、撤销编辑、清空、触摸移动、独立宽高、刷新恢复、视口收窄和本机服务拒绝无令牌请求。 |
| Linux | 见下节。 |
| SteamOS 游戏模式 | 未执行。当前无可访问的 Ally X 或其他目标设备。 |
| 源码包独立复现 | 从分发的开发源码 ZIP 解压，在新目录通过锁文件重建并回归，两个 ZIP 逐字节一致。 |

stock 会报告缺少 `t9_processor`。adapted 临时移除该项。macOS 两组均出现 ASCII bindings 或 OpenCC 配置警告。候选与编辑验证仅覆盖已列用例。

## Linux 执行范围

在隔离的 Alpine Linux 3.23.4 aarch64 虚拟机，使用 Node v24.22.3、Python 3.12.13、GCC 和发行包 librime 1.15.0 + Lua。

- `node --test tests/unit.test.ts` 5/5，通过。
- `python3 -B -m unittest discover -s tests -p test_diagnostics.py` 1/1，通过。
- `scripts/run-rime-probe.sh ./ice` 通过。通过 pkg-config 构建两个 C 程序，stock 和 adapted 各 4/4。adapted 连续输入、翻页、候选提交、空格、退格与清空通过。stock 缺少 `t9_processor`，两组均有 ASCII bindings 警告。

Linux 的执行证据限于本地逻辑、诊断导出与原生引擎。该环境与 SteamOS x86-64 的运行时、合成器及游戏输入链路不同。

## 集中实机准入

需要确认真实触屏后面板区域的一致性、键盘外触摸、手柄动作、游戏布局和焦点、Steam / Proton / WoW Unicode 实收、以及禁用/卸载的恢复行为。一次集中验收执行 A/B/C/D 组合并导出 JSON，依实测决定后续原生悬浮或其他方案。[实机验收清单](device-test.md)
