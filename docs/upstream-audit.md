# 上游源码审计

2026-11-29，克隆文档中 12 个参考 Git 仓库，并下载 Smaller Keyboard 的实际发布包。Decky Loader、Decky 前端类型、CSS Loader、Gamescope、SteamTracking 和 Valve Deck Stable 客户端发布包用于交叉核验。下表固定到本次阅读的提交或发布件 SHA。历史来自克隆的最近 20 个提交，不能据此推断完整发布历史。未运行第三方安装器、完整插件及发布二进制。

## Decky 插件及样式

| 项目和固定版本 | 许可、关键源码、可复用性 |
| --- | --- |
| [Decky Plugin Template](https://github.com/SteamDeckHomebrew/decky-plugin-template/tree/b75c4e98065dd05e8edf29b38c5b8766bdf1687d) | BSD-3-Clause。`rollup.config.js` 调用 `@decky/rollup`，`src/index.tsx` 返回 `definePlugin` 描述及 `onDismount`。`main.py` 的示例后端、默认设置、Docker 和 root flags 省略。历史 11-23、11-24 修改模板，4 月移除 file picker 旧说明。 |
| [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader/tree/a1bb3f74d3eb6e3612c6ba3cbfffc2c59980ead0) | 根 GPL v2。`backend/decky_loader/plugin/plugin.py` 根据是否有 `main.py` 判断 passive，`browser.py::_unzip_to_plugin_dir` 解包到插件目录，前端 `src/plugin-loader.tsx` 从 `dist/index.js` 加载并在卸载路径调用 `onDismount`。开发者页有本地 ZIP 选择器。11-21 的 `24082fe` 明确改变 Steam Beta/Frame 支持，不能把 HEAD 当作设备所需 Loader 版本。 |
| [Decky 前端运行时和类型](https://github.com/SteamDeckHomebrew/decky-frontend-lib/tree/6d261d9d3404b5e5b8d6a33b0d4db7ddf43d7c8e) | 根 LGPL v2.1。`src/globals/steam-client/Input.ts` 声明 ControllerKeyboardSendText 及游戏/关闭回调，用户键盘回调的类型并不精确。根据 Valve 实际调用约束本项目接口。11-24 更新到 5.0.2 并修复类型。工程 npm 版本按模板的 4.11.0 精确锁定，前端实际由 Loader 提供。 |
| [Keyboard Opacity](https://github.com/kaioh1990/decky-keyboard-opacity/tree/e56587b1aafa20ba7f9c8c1427b7503292350dec) | BSD-3-Clause。`src/index.tsx::getClasses/buildCss/applyStyles` 通过模块导出定位样式，修改 BackgroundGlass 透明度和 Positioner 布局，在 SteamUI 窗口注入 style，并每 3 秒补写，`onDismount` 移除。没有修改合成器的路由或区域。11-17 首次源码提交，之后仅安装说明历史。仅参考。 |
| [Smaller Keyboard v1.2](https://api.deckthemes.com/themes/6f827f3b-3ba6-4b6e-851c-f912c3d15217) | [社区首发](https://www.reddit.com/r/SteamDeck/comments/14msr4a/) 指向较早 v1.0，现有主题分发版本 v1.2（2023-07-04）。[Blob](https://api.deckthemes.com/blobs/719ec2d6-d36b-4334-bf75-5db4ec7717a7) SHA-256 `5d18b368503357fb06315072ed4153f2570d4483745a73cc55556e639c4e529a`。包内仅 `theme.json/shared.css`，没有独立许可证或可核对 Git 历史。CSS 对旧版容器和 Modal 类分别缩放、平移，默认 0.5 倍。无触摸/焦点处理。只参考，不分发。 |
| [CSS Loader](https://github.com/DeckThemes/SDH-CssLoader/tree/295150180e278fac6c3f45e2295f1ff1f28f92f8) | GPL v3。`css_remoteinstall.py::install` 从 themes 元数据获取 blob，`css_loader.py` 通过 theme/patch 注入。2026-05 有 Steam 更新后的视觉修复，10-08 清理日志。M0 不依赖它。 |
| [VaporType](https://github.com/dmitrii-galantsev/VaporType/tree/53b499c6351d821ab2a3cd3f857387540e70fb4c) | 代码 MIT，`keyboard/data/DATA-LICENSES.md` 单列词表和模型。Decky `src/keyboard.ts::inject` 从插件自身加载前置词表/引擎和 patch。另有 `keyboard/src/inject.mjs` 通过 CEF 调试连接的入口。`patch.js::findKeyboard` 从原生 key 的 React Fiber 找到 HandleTrackpadClick，生命周期 hook 在卸载时释放输入状态，能力探测检查 ControllerKeyboard 两个方法。属于 Steam UI 原生键盘上下文。11-18 改双拇指、练习和原子更新，且有前一版测试记录。M0 只参考生命周期和恢复方式。 |
| [BetterKeyboard](https://github.com/chenx-dust/BetterKeyboard/tree/01d52c6abd9cff20fa2b981a5b7f91a572eb6d02) | BSD-3-Clause。`main.py::find_keyboards/grab_keyboards/forward_keyboard_events` 抓取 evdev，Decky `emit` 传至前端。`src/utility/context.ts` 包裹原生显示/隐藏管理器，`keyboard.ts::CreateRawKeyboardListener` 将键位转换为 `TypeKeyInternal` 或原生候选命令。3-03 加候选翻页与黑名单。这个项目解决实体键盘驱动原生 IME，可作为会话/键码线索，输入设备抓取不进本包。 |
| [WoWDeck Input](https://github.com/iCodyYang/WoWDeck-Input/tree/1f7b4faf4276cb34e52e0a239b86d9cf9c08b7fe) | 代码 BSD-3-Clause，另有 LGPL v3 五笔数据、MIT Murmur 派生文件及 evdev 声明。11-05 初版，11-09 v2.0 语音/掌机，11-11 v2.0.1。`context.ts::ownedKeyboard` 校验活动窗口、`/keyboard`、管理器及键盘节点，`wubi.ts::attachWubi` 候选直接进入 `HandleVirtualKeyDown(text)`。`display.ts` 用 `[id="virtual keyboard"] > [role="grid"]` 改候选区。`voice/game.py::paste_draft` 则用带焦点检查的剪贴板和游戏伴侣入口。仅借鉴直接提交和会话边界。没有把五笔路径当成本项目在目标 Proton 或 WoW 上的测试结果。 |
| [OpenSwipe](https://github.com/itsdestin/openswipe/tree/ba7f360f4083519810443cc4278b9f49399375f7) | 按 REUSE 和文件头审计，Gaming helper 为 MIT，KDE/Qt 集成部分 GPL，字典/训练包另有条款。`gaming/helper/swipekb_helper/helper.py::_send_text` 在 SharedJSContext 经 CDP 调用 ControllerKeyboardSendText，配合 `gaming/contract/gaming-contract.json` 与 `tools/steam-canary` 检查 Valve 发行文件。其 Gaming Mode 记录区分 Steam UI 页面及 SharedJSContext，并在 VM 记录普通字符、Return 和高负载时偶发损坏。11-28 更新 0.6.2-1 与语言提示。采用发布包静态比较思路，自行实现，未引入用户服务或调试端口。 |
| [Master Keyboard](https://github.com/soullegacyvn-ux/Master-Keyboard/tree/39511a9ceed502ed4e354c9895476d762ad0915b) | 根 LICENSE 为界面和主题版权声明，未给出普遍可复用授权，KLE Render、Phosphor、二维码、字体及 Decky 各有独立条款。`main.py` 注册管理器 paste handoff，`paste_gamescope_codex` 启动 `assets/gamescope-paste.py`，还含 companion 和更新功能。11-27 至 11-29 连续发布 1.2.13–1.2.15。仅作为交互参考。 |

## 引擎和窗口系统

| 项目和固定版本 | 许可、关键源码、可复用性 |
| --- | --- |
| [librime HEAD](https://github.com/rime/librime/tree/ecc42fd551a640ec4c82d0eb2d7ec60d542a87d6) 与 [实测 1.17.0](https://github.com/rime/librime/tree/33e78140250125871856cdc5b42ddc6a5fcd3cd4) | BSD-3-Clause。`src/rime_api.h` 函数表接入 `src/rime_api_impl.cc` 的创建会话、ProcessKey、GetContext、候选迭代、SelectCandidate、GetCommit、清空及销毁。使用 `deployer_initialize` 注册部署任务，`initialize` 启动服务，再部署 schema。HEAD 11-27 连续变更 CMake 和 Boost 下限，编译验证使用固定 1.17.0 厂包。 |
| [rime-ice T9](https://github.com/iDvel/rime-ice/tree/927e1cf1d3eeb9bf4be85e3f684dba4dd485b6f6) | GPL-3.0-only。目标 `t9.schema.yaml` 继承 `rime_ice.schema.yaml`，设置 T9 prism、字母到数字的 algebra、`t9_processor`、Lua 翻译器与 OpenCC。继承或引用的来源还有 `default.yaml`、`rime_ice.dict.yaml` 导入的 `cn_dicts`、简繁/Emoji、英文词典、Lua 和其他资源。部分词表含外部数据来源，后续须逐文件核对可分发数据与衍生声明。本 ZIP 未收录上述资源，离线测试从固定提交取副本。11-11 中文词库更新，之前含英文词表迭代。 |
| [ibus-rime](https://github.com/rime/ibus-rime/tree/57fba74724611b3c21e36656123fb62cf10b759c) | 根 GPL v3，Freecns 图标另有许可。`rime_main.c` 用 IBus 工厂注册 `rime`，`rime_engine.c::ibus_rime_engine_process_key_event` 调用 `process_key`，处理 preedit、查找表、提交、focus in/out。CMake 安装 IBus component XML 及引擎。9-03 修复非内联预编辑的候选定位。安装引擎本身不意味着 Steam 的语言选择器会选择它。 |
| [Doubao Murmur Linux](https://github.com/lilong7676/doubao-murmur/tree/1bf811290193743465db4455fc876c81fd69e04b/linux) | 根 MIT。此次克隆可读。`linux/src/doubao_murmur/keyboard/keyboard_window.py` 中 Gtk.GestureDrag 分别驱动拖动与缩放，独立按键组件用不可聚焦控件。X11 移动/缩放和 GTK 非焦点提示随桌面后端有差异，`paste/paste_helper.py` 还处理可能夺焦的桌面场景。11-12 合并 Linux 修复与键盘快捷键。MIT 源码未拷进本项目。 |
| [SplitKeyboard](https://github.com/ferose/SplitKeyboard/tree/c11a0f90651aa2f6a07de69fc57928c4d22124c3) | 根 GPL v3，`splitkeyboard/src/splitkeyboard.cpp` 文件头为 GPL-3.0-or-later。Qt 设置 WindowDoesNotAcceptFocus，`setMask` 和 XShape input shape 分别控制视觉/触控，XTest 发键。KWin Xwayland 输入形状维护依赖真实 X11 对象，6-10/11 主要修补 KGlobalAccel 快捷键启动。仅作窗口与输入区域参考。 |
| [Gamescope](https://github.com/ValveSoftware/gamescope/tree/7ed5e25f565f49d8be35fbf3cf1747020ec17e97) | BSD-2-Clause。`src/wlserver.cpp::wlserver_handle_touch_down → wlserver_touchdown` 先做输出方向及 focus window offset/scale，Passthrough 给 `wlserver.mouse_focus_surface`，另有触摸转鼠标、禁用等模式。`src/steamcompmgr.cpp` 选窗口并设置 mouse/keyboard focus。该层在 CEF DOM 上游。11-26 修改 KMS lock，11-27 Wayland backend 图像描述。此 HEAD 不是目标设备已安装构建。 |

## Valve 发布包证据

| Steam 发布包 | 文件及 SHA-256 |
| --- | --- |
| Deck Stable ubuntu12 `1792618285` | [Valve manifest](https://client-update.akamai.steamstatic.com/steam_client_steamdeck_stable_ubuntu12)，[steamui_websrc_all ZIP](https://client-update.akamai.steamstatic.com/steamui_websrc_all.zip.24dd80531ce5c8cf19b5bfdd2e580ab55ebf8365)，`275f353463226631c3a43e90994f65a64262c30a961dccd257ccfc4b08f2f1a1` |
| Deck Stable steamrt64 `1794536281` | [SteamTracking 固定镜像 manifest](https://github.com/SteamDatabase/SteamTracking/blob/678910504f4775673c04c4dc9412c312b7c136d5/ClientManifest/steamdeck_stable_steamrt64)，[Valve ZIP](https://client-update.akamai.steamstatic.com/steamui_websrc_all.zip.6b12af2378a42fe50e9fc3d8b636c5679e917581)，`c4ef0ef15369de9076657e67af5b218d95d71402ed3f92a1b3d096fb06a7b69b` |

两份包均核对完整 SHA。Valve 发布 JS/CSS 仅作静态分析，不转载。以下为 1794536281 的字符偏移，早期构建对应值由 `scripts/audit-valve.py` 输出。

| 链路 | 入口及证据 |
| --- | --- |
| 唤起及关闭 | `sp.js` 12491572 附近注册原生游戏、用户、关闭回调。`OnModalKeyboardMessage` 关闭侧栏，按当前应用和运行场景选窗口，在 Gamescope 或 Overlay 路由到 `/keyboard`，另有内联路径。`OnGameKeyboardMessage` 进入 `/gameapiosk` 并传入游戏键盘参数。`OnDismissKeyboardMessage` 通知各管理器。`IsShowingVirtualKeyboard.Subscribe` 随可见性变化通知。 |
| 挂载及几何 | `sp.js` 11163711 为导航根 `virtual keyboard`，导航包装器将 navID 注入 DOM id。外层使用普通、模态、桌面容器，内联路径可额外渲染 Positioner + darkblur。实际按键面板在懒加载的 `virtualkeyboard.js` 47897（包含 `SetKeyboardDiv` 和 `role="grid"`）。老版本仍在 `sp.js`。模态容器 CSS 四边贴合窗口。内层网格可单独变换。原生 `UpdateWindowSize` 对桌面 standalone 用 DPR 和窗口方法调尺寸，模态按输入字段位置选锚点，两者均不是 Gamescope 命中证据。 |
| 触摸及焦点 | `virtualkeyboard.js` 48175 附近把 touch start/move/end/cancel、鼠标及手柄处理绑定到内层网格。外层导航可保持虚拟焦点。原生窗口上的 active element 事件会重置 IBus 上下文。Gamescope 的表面选择与 CEF 命中是两层。 |
| 上屏 | `virtualkeyboard.js` 27483 的 `OnCommitText` 进入 `HandleVirtualKeyDown(text,false)`。随后 `sp.js` 11590436、11591381 依次处理原生命令并 `DispatchKeypress`，优先交给原活动目标的 `onTextEntered`，普通游戏 fallback 经 11593657 的 `SteamClient.Input.ControllerKeyboardSendText`。未读取闭源 native IPC 的目标端实现。 |
| IBus | `sp.js` 6094495、6102086 附近创建 context，声明 PREEDIT_TEXT、LOOKUP_TABLE 等能力并 focus_in，消费 commit/forward/delete 信号。内置简繁拼音固定映射到 pinyin，切换时设置全局引擎，两包均无字面 `rime` 引擎映射。引擎存在和提交成立需要各自的运行证据。 |
