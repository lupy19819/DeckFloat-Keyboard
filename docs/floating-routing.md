# 原生悬浮与输入路由调查

本轮对照固定 Valve Deck Stable 发布包 `1792618285` 和 `1794536281`，以及固定 Gamescope 源码。下载包是静态证据，安装在 Ally X 上的 Steam 和 Gamescope 构建仍需记录。[固定版本和校验值](upstream-audit.md)

## 网页布局和遮罩

| 问题 | 本轮证据及界限 |
| --- | --- |
| 可以隐藏原生键盘背景吗？ | 内联容器由 `Positioner` 渲染为网页流中的父节点，其直接子节点是 `BackgroundGlass` 的 darkblur 外观和键盘导航根。Keyboard Opacity 从模块导出的 class map 识别并压低背景透明度，另行定位 Positioner。D 探针用同类能力检查和严格的兄弟节点匹配，实测计算样式为透明后才报告成功。对于 `/keyboard` 或 `/gameapiosk` 的外层模态，Steam 可以不渲染这个 Positioner。原生快捷键的 `/keyboard` 路由本身请求 clear 背景并调用 `ShowModalKeyboard`。如果仍见遮挡，应先定位实际由键盘面板、通用对话框或合成层绘制的区域。D 跳过非内联结构。 |
| 可以解除网页占位吗？ | Valve CSS 的 Positioner 基础规则使用相对定位。Keyboard Opacity 将其改为绝对定位。Smaller Keyboard v1.2 的 `shared.css` 分别对旧版 inline / Modal 类做缩放和平移。浏览器夹具实测 D 让被挤压的网页内容恢复 260 CSS px，关闭或挂起时恢复原占位。游戏的渲染缓冲、Gamescope 布局和原生合成层级是另外的观测项。 |
| 视觉位置与 CEF 触控能一致吗？ | A 在 CSS 坐标系约束面板并验证实际位置、尺寸和中心命中。B 分别记录矩形、网格事件路径、导航根和键位命中，保留面板缩放后的真实触摸诊断。三档浏览器回归在拖动、调整后点到预期原生键位替身。Valve 的 `virtualkeyboard.js` 仍由原生事件处理层计算触控与按键。物理手指通过 Gamescope 到 CEF 的坐标尚未测。 |
| 面板以外能触到游戏吗？ | Gamescope 单输出分支若检测到具有 `inputFocusMode` 的 overlay，先把 overlay 选为 `inputFocusWindow`。触摸下发走这个表面的坐标变换和 `mouse_focus_surface`。源码没有在这条路径用键盘 DOM 矩形逐点选择 Steam 层或游戏层。CEF 内透明和冒泡行为改变不了这个选择。B 能辨别外侧触摸是否到过 Steam 窗口，但只有游戏端可观测反馈才能证明外侧触摸送达。 |
| 打开键盘能保留游戏手柄吗？ | Valve 的 `/keyboard` composition 分支选 `OverlayKeyboard`，在 `EnsureCorrectGameOverlayState` 中按 false 通知游戏 overlay active。键盘组件另用 `StartControllerInputWatchdogTimer` 设定 Steam Input 的键盘 action set，并定期续设，关闭清除。两者是独立路径。Gamescope 的 focus mode 2 可让 Wayland 键盘焦点回到游戏，而鼠标/触摸仍走 overlay。这条焦点分支也不能证明 Steam Input 的摇杆、按钮一定送到游戏。 |

上游样式证据见 Keyboard Opacity 的 `src/index.tsx::getClasses/buildCss/applyStyles` 和 Smaller Keyboard 发布件的 `theme.json/shared.css`。D 保留 Steam nav、模态目标、事件和背景节点，只在已识别的活动网页内联会话调整两个样式属性。[Keyboard Opacity 固定源码](https://github.com/kaioh1990/decky-keyboard-opacity/blob/e56587b1aafa20ba7f9c8c1427b7503292350dec/src/index.tsx) · [Smaller Keyboard 分发包](https://api.deckthemes.com/blobs/719ec2d6-d36b-4334-bf75-5db4ec7717a7)

Valve 1794536281 的 `steamui/sp.js` 包含 `ComputeOverallMinimumRequestedComposition`、`EnsureCorrectGameOverlayState`、`SetOverlayState` 与内联 Positioner 渲染。原生网格、触摸 handler、输入 watchdog 在 `steamui/virtualkeyboard.js`。该版本的 `sp.css` 可查到 Positioner 相对定位、模态容器全窗定位及桌面 overlay 类的特殊事件透传样式。以 `scripts/audit-valve.py` 核验两份包中关键入口，近期包变更曾将按键网格迁到懒加载 chunk。[Valve 1794536281 发布包](https://client-update.akamai.steamstatic.com/steamui_websrc_all.zip.6b12af2378a42fe50e9fc3d8b636c5679e917581)

Gamescope `steamcompmgr.cpp` 的 overlay focus 分支约在 5411–5560 行，`update_touch_scaling` 约在 2962 和 3451–3464 行。Xwayland 的 `STEAM_INPUT_FOCUS` 是窗口属性，变化触发重新选焦点。这个决策以目标表面为单位。`wlserver.cpp::wlserver_touchdown` 约在 3593–3645 行，Passthrough 是将原始触摸按变换交给选中表面，其他模式包含模拟鼠标、轨迹板或禁用。`44f4a01` 的 popup hit-test 修复发生在当前 XDG 表面的弹出树内，也未提供 Steam overlay 到游戏的 DOM 区域跨表面分发。[Gamescope 焦点和合成源码](https://github.com/ValveSoftware/gamescope/blob/7ed5e25f565f49d8be35fbf3cf1747020ec17e97/src/steamcompmgr.cpp#L5411) · [Gamescope 触摸分发源码](https://github.com/ValveSoftware/gamescope/blob/7ed5e25f565f49d8be35fbf3cf1747020ec17e97/src/wlserver.cpp#L3593) · [XDG popup 变更](https://github.com/ValveSoftware/gamescope/commit/44f4a01f7b8c8c811bf8d550808c2d56ad327965)

## 下一道判断

实机对照 B 基线、A+B、A+B+D。若 CEF 已收到区域外触摸而游戏无反馈，记录为 overlay 仍捕获。若 CEF 无计数且游戏有反馈，记录为该组合下游戏收到触摸。两边均无反馈时继续保留未知，检查测试控件、触摸模式及焦点。手柄的摇杆、方向、确认键分别测试。若放弃 overlay 输入焦点才能获得游戏输入，但随之失去触控键盘或输入目标，应把现有原生路线判为尚不能完整满足悬浮需求。最终路线仍取决于这一结果。
