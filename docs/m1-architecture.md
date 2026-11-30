# M1 原生模态与九键集成

## 产品门槛

M1 允许保留 Steam 原生模态输入会话。基础体验要求掌机上可移动、可独立调整宽高、避开聊天框并正常输入，原生布局、唤起和关闭方式可恢复。面板外触摸和键盘开启期间的游戏控制作为增强能力单独记录。最终实现及分发架构取决于运行时验证。

## 模态路由及生命周期

Valve Deck Stable `1794536281` 的 `steamui/sp.js` 中，`OnModalKeyboardMessage` 在 Gamescope 或 overlay 通过 `NavigateWithoutChangingFocus` 切换至 `/keyboard`。该路由的组件指定 `background:"clear"`，调用 `ShowModalKeyboard`。管理器 `CreateVirtualKeyboardRef` 返回带目标身份的引用，`ShowVirtualKeyboard(ref, props, true)` 切换模态状态。布局渲染代码的分支在模态态返回 `ModalVirtualKeyboardContainer`，按键网格子节点由独立的 `steamui/virtualkeyboard.js` 渲染。内联网页才有额外的 Positioner + darkblur 背景。

M1 在已验证的 `virtual keyboard` 导航根中保留原生按键网格，并支持两种呈现。原生布局移动同一网格，按原始几何应用双轴尺寸。九键使用自身网格，在本地引擎准备好且面板几何、中心命中符合预期后才隐藏原生网格，可切回。两种呈现均复用同一个 Steam 会话和焦点。M0 D 继续只作用于识别到的网页内联层。 [Valve 发布件和两个版本的校验](upstream-audit.md)

九键通过 `HandleVirtualKeyDown(text, false)` 提交普通文本，通过同一入口发送受限的退格。提交前重复校验活动窗口、可见管理器、DOM 焦点、路由、会话引用和活动文本目标。Steam 文本框须是可编辑的非敏感类型。游戏手动 `/keyboard` 路径要求匹配的模态标记、有效运行应用、文档焦点和 Steam 原生 fallback 分支。异步候选响应在焦点、窗口、路由、原生目标或会话变化时失效。Steam 私有方法不提供目标端回执，游戏内部同一窗口的实际插入点仍需在目标设备上观察。候选按钮只有经过可信触摸或鼠标点击才操作，不发送 Enter。游戏手柄事件进入原生 nav 时恢复原生呈现。

## T9 组件与当前范围

普通 librime 的默认组件表没有 `t9_processor`，本地验证也捕获了缺组件报错。配置中存在组件名不能注册 C++ 组件。[固定 librime 源码](https://github.com/rime/librime/blob/ecc42fd551a640ec4c82d0eb2d7ec60d542a87d6/src/rime/setup.cc)

Hamster 固定提交 `1ff7f757529df4fcc2bfff46a91557071efb29b0` 的 CI 指向另一个 LibrimeKit 构建仓库和 iOS Framework，本轮未能获取该构建仓库源码。Xime 固定提交 `0585c28637847087ad61262a563e23d8011bbe34` 中则有具体的注册路径。`app/src/main/jni/librime-t9/src/t9_module.cc::rime_t9_initialize` 注册 `t9_processor`、`t9_filter` 和 `t9_date_translator`。模块源码有候选码缓存、分段、撤销和 JNI 映射，且其 `test_engine/CMakeLists.txt` 指向配套 librime 源码和构建目录。Xime 根许可为 GPLv3。模块需要兼容原生 ABI、schema 注入和各自授权核对，当前没有混入产品。 [Hamster 固定源码](https://github.com/imfuxiao/Hamster/tree/1ff7f757529df4fcc2bfff46a91557071efb29b0) · [Xime 固定模块源码](https://github.com/ximeiorg/Xime/tree/0585c28637847087ad61262a563e23d8011bbe34/app/src/main/jni/librime-t9)

本轮选用已验证的基础数字拼音配置。暂存器在本地固定 rime-ice 副本中移除未提供的组件，继续使用 speller algebra、script_translator、Lua 与编辑机制。实测包含完整连续拼音、混合拼写、长句、候选排名和 opt-in 用户词频。纯简拼存在样本缺失，提交后联想尚未出现。此行为范围由 `tests/rime-quality.py` 记录，不能按其他输入法的完整 T9 模型宣传。

## 离线运行时

Decky 后端在普通用户模式按需启动一个本地 helper。单会话随机 token，严格命令集，一次一个请求，关闭或卸载时停进程。用户词频默认关闭，默认档给 Rime 应用 `translator/enable_user_dict: false`，启用后使用单独的 `t9-learning` 用户目录。输入及候选不写入探针日志。

`scripts/stage-linux-rime.sh` 在 glibc x86-64 Linux 构建 helper，从可信构建机收集所用 librime 及 Lua 动态依赖，保留宿主机 glibc/loader 约束。运行时位于 Decky 插件用户数据目录，使用私有库路径和显式 Lua 模块。缺失、初始化失败或目标不确定时恢复原生。本轮单独交付本地验收用的 x86-64 运行时归档，随附固定的词库源码、Debian 依赖版本和许可证。Decky ZIP 和项目开发源码 ZIP 保持小体积。面向公开发布时仍需复核外部词库权利、第三方依赖源代码义务和目标构建 ABI。
