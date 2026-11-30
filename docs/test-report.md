# M0 测试与交付报告

## 版本 / commit

`0.0.1-m0`，2026-11-29，交付版本标记 `v0.0.1-m0`。发布物为实机试验包。

## 实际实现与改动

| 文件 | 实现 |
| --- | --- |
| `src/index.tsx`、`plugin.json`、`package.json`、`pnpm-lock.yaml`、`tsconfig.json`、`rollup.config.js` | 独立 Decky 前端工程。分开控制三个探针，默认关闭，支持卸载 cleanup。 |
| `src/adapters/steam/contract.ts`、`probes.ts` | 根据固定包中已知的导航根和键位结构核对活动窗口，观察会话显示/关闭、应用焦点变化和目标引用。C 在显式操作后调用原生文字入口。 |
| `src/layout/geometry.ts`、`float.ts` | A 的归一化位置、边界、指针捕获、拖动及缩放和几何失败恢复。 |
| `src/diagnostics/events.ts` | B 以汇总计数观察 CEF 命中和焦点。 |
| `backend/rime_probe.c`、`scripts/run-rime-probe.sh` | 本机离线 librime C 探针，两个独立临时用户目录做对照。 |
| `scripts/audit-valve.py`、`scripts/package.py`、`prototype/mock.html`、`tests/` | 可复查的 Valve 静态断言、打包清单、Chromium 夹具及回归。 |

## 复用来源及许可证

Decky 模板 BSD-3-Clause，内嵌的 Decky API LGPL v2.1。详见 [第三方声明](../THIRD_PARTY_NOTICES.md) 和 [上游审计](upstream-audit.md)。插件使用原生输入路径，本机 Rime 探针独立运行。

## 已执行的构建 / 测试及结果

环境为 arm64 macOS 15.4、Node v24.11.1、pnpm 11.25.0、TypeScript 5.9.3、Chromium 158.0.8127.37。Linux、CEF、Proton 与物理触摸没有在这台 Mac 上运行。

| 执行项 | 结果 |
| --- | --- |
| `pnpm install --frozen-lockfile` | 通过，固定工程依赖。 |
| `pnpm build` | 通过，严格 TypeScript 检查、Decky Rollup ESM 和 source map。 |
| `node --test tests/unit.test.ts` | 4/4 通过。三个视口分别组合五个缩放值及边界/中间点，另测试缩小视口后保持归一化位置。 |
| `node tests/browser.mjs` | 1920×1080、1600×900、1280×800 CSS px 均通过。Chromium 合成触摸驱动实际 CSS、DOM、指针信号和控件。覆盖拖动、多点及取消后重新操作、缩放后原生键命中、面板外 mock 元素点击、外层捕获反例、焦点转移与密码字段拦截、脚本点击拦截、C 精确入参和单次提交、缺 API、错 DOM、变换祖先触发撤销、提交接口抛错及游戏路由检查。每档 50 次快速开关，共 150 次，检查关闭后控件移除和注册数量，卸载后归零，页面无未捕获异常。浏览器输入框负责 mock 接收和核对固定样本。 |
| `node tests/bundle.mjs` | 通过，使用简化的 Decky 运行时全局加载实际 ESM 产物，核对 manifest 名称、默认 passive 初始化、卸载入口。 |
| `python3 scripts/audit-valve.py …/steam-ui.zip …/steam-ui-64.zip` | 通过，两个 Valve 发布包 SHA-256、唤起/关闭、内层面板、触摸、文字分发和 IBus 路径。仅静态检查。 |
| `scripts/run-rime-probe.sh /tmp/deckfloat-m0-upstream/ice /opt/homebrew/opt/librime` | 实际编译运行，Clang `-Wall -Wextra -Werror`。Homebrew librime 1.17.0、可用 Lua 模块、固定 rime-ice。stock / adapted 均 4/4。四组数字全部消费，候选索引从 0 开始分别为 0、0、1、0，UTF-8 commit 与预期逐字匹配。 |
| `pnpm package`、`unzip -t`、`shasum -a 256 -c` | ZIP 严格清单、正确单根目录、常规文件权限、内容逐字节校验、CRC 和 SHA-256 通过。 |

Rime 首次调用仅初始化引擎时，`deploy_schema` 报缺少 `schema_update` 任务。加入 librime 自身的 `deployer_initialize` 后完成编译部署。stock 配置报告缺少 `t9_processor`，仍能由其余处理器产生四组候选。adapted 组临时去掉这一配置条目并消除该报错。两组都报告缺少 ASCII bindings 和 OpenCC 配置 schema 警告。没有以此测试确认分页、编辑、简拼、错误拼写容错、词频、标点、长句及端到端上屏。

## 目标设备验证

**未执行。** 当前会话的开发机是 macOS，未连接可访问的 ROG Xbox Ally X 或 Steam Deck。SteamOS 构建、Steam 构建、Decky 版本与通道、Proton 版本和该设备的 FPS/触摸输入均未知。Valve 发布包版本仅表示源码样本。

建议集中在一次实机测试中记录以下结果。先用原生方式唤起，检查原生英文和预装拼音的正常路径，A/B/C 各自验证后再组合。

1. 记录设备、SteamOS build、Steam client build / channel、Decky build、Proton 版本、分辨率、Steam UI 缩放、游戏渲染分辨率、已开启的键盘主题。先用 Steam 搜索框和空白 Proton 编辑器，后到 WoW 聊天框。
2. A 关闭、B 开启，记录原生显示矩形与 DPR。A 开启后从四角和中间测试缩放与原生按键、长按、手柄移动和原生关闭。特别核对按键反馈位置、宽高、黑底/模态占位、有无按键被把手盖住和外层事件。
3. 在有可见点击反馈的受控游戏界面画出面板内外各三个位置，用实体触摸分别点击，记录 Game/CEF 哪一侧收到。在 B 外侧事件计数增加但游戏没有反馈时，进一步核对空白处是否被 Steam overlay 捕获。字母输入后继续移动和缩放，确认同一输入框仍保持插入位置。
4. 在 Steam 文本框和一个已装的 Proton 普通编辑器中分别启用 C。优先使用已有的 Windows 记事本或编辑器的两个空白字段，不依赖账号。两次有效触摸只应得到一份 `DeckFloat 中文验证 123，OK`，没有换行或确认。准备后换焦点或关闭，确认旧准备失效。成功之后再在 WoW 空白聊天框中验证输入，使用原生取消清空。
5. 关闭全部探针、重复打开原生键盘，然后卸载 ZIP 并再次核对原生输入、游戏手柄和关闭恢复。在目标设备还需覆盖实际 50 次开关、UI 缩放、休眠、Steam 重启和键盘主题冲突。记录每项通过、失败或未测，遇到路由或中文阻塞时保留运行证据。

| 文档测试项 | M0 状态 |
| --- | --- |
| T01–T02 | CSS 视口与合成触摸回归通过，游戏模式和物理输入待验。 |
| T03 | 会话状态已实现，跨会话持久化属于 M1。 |
| T04 | 本机 librime 四组准确提交，独立于 Steam。 |
| T05–T07 | 固定 Unicode 与会话拦截的 mock 路径通过。完整 T9 操作和游戏端 Unicode、焦点仍待验证。 |
| T08–T09 | CEF 模拟可区别外层拦截。实际 Gamescope 路由、关停后的游戏体验待验证。 |
| T10–T11 | 缺 API、错结构、几何回退和 150 次浏览器回归通过。IME 崩溃、后端超时属于有后端后的验证，真机仍待执行。 |
| T12 | 安装说明提供冲突隔离步骤，未执行实机共存测试。 |

## 已知限制与原生回退

A 操作的视觉范围是按键网格。原生 Positioner、模态背景和 Gamescope 的表面输入区域由原生逻辑维持。外侧是否穿透、CEF 坐标比例、Steam 侧窗口与实际游戏焦点一致性、游戏内 Unicode 能否送达仍然未知。探针按钮有意限制在测试期和当前会话。前端的事件资源、CSS 和控件在关闭、禁用或卸载时清理，已用模拟回归检验。实际 SteamOS 原生行为恢复需目标设备确认。

## 安装包与复现方式

`artifacts/DeckFloat Keyboard M0.zip` 和同名 `.sha256` 配套交付。[README](../README.md) 有构建、验证、安装与离线恢复步骤。

## 下一阶段准入条件

在 Ally X 游戏模式确认 A 的真实按键命中、B 的外部事件路由和游戏焦点、C 的受控 Proton 文本字段和 WoW 聊天框完整样本，以及关闭/卸载后原生键盘可用。任何失败应明确归属 DOM、合成器、Steam 输入分发或应用层，再决定是否进入 M1。
