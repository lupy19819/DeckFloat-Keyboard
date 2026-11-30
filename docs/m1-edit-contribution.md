# M1 输入编辑补丁（协作开发，非发行版）

基线：用户提供 `DeckFloat Keyboard v0.1.0-m1 Source.zip`，不更改产品版本号、Decky 插件标识、原生提交接口及 Rime 二进制。仅作为 Codex 合并的源码贡献。

## 已修改

- `src/product/edit.ts`：将输入编辑提取为可独立测试的状态转换模块。没有拼音时直接提交字面字符；有拼音且存在候选词时，标点/0 等字面输入先显式选中当前页首个候选，若完整提交，将中文和字面字符合并为一次调用。如果候选仅解决部分拼音，保留剩余拼音并提示，不提前插入标点；无候选则提示，不静默丢弃输入。清空意外返回提交时失败并回退。
- `src/product/panel.ts`：每次异步返回和实际提交前重新确认原生会话、目标和代际编号；检测到失效时标记旧 Rime 组合状态需要清除，避免下次输入继承旧会话。重置后校验无 preedit / commit。保留原本的异常回退、受信任触控要求和队列上限。不添加自动发送、剪贴板注入、系统修改。
- `src/product/t9.ts`：存在未确认拼音时，中/英/数字/符号切换不再静默清空组合；提示先选词或主动清空。对模式栏增加防挤压设置。原生回退仍按原有行为工作。
- `tests/edit.test.ts`：新增 14 个编辑状态单元测试；纳入 `package.json` 原有 test 命令。
- `tests/rime-edit.mjs`：使用 M1 实际运行时的 5 项集成断言，不修改词库及运行时。
- `tests/browser.mjs`：增补真实触控模拟测试用例，等待 Codex 在可用环境运行。

产品决策：标点/数字默认确认当前显示的第一个候选，而不是无条件清空或自动猜测整句；切换布局时必须显式选词或清空。此行为可根据实际体验调整。部分转换时需再次点标点，不做自动补发，以免误输入。提示与拼音暂共用现有窄栏，视觉可读性需实测。原生键盘切换、关闭和系统导航维持现有行为。

## 实际验证

环境：Linux x86-64，Node 22.16.0（实验性 type stripping），TypeScript 5.8.3（系统自带），Python 3.13；不是目标 SteamOS。使用用户交付的 M1 x86-64 Rime runtime。

- `node --experimental-strip-types --test tests/unit.test.ts tests/edit.test.ts`：20/20 通过（旧 6、新 14）。
- `python3 -B -m unittest discover -s tests -p 'test_*.py'`：3/3 通过。
- `tsc --noEmit --strict --noUnusedLocals --noUnusedParameters --skipLibCheck --target ES2022 --module ESNext --moduleResolution bundler --allowImportingTsExtensions src/product/panel.ts`：通过，包含本轮前端模块的依赖链，不代表完整项目类型检查。
- `node --experimental-strip-types tests/rime-edit.mjs /path/to/t9-runtime`：5 项断言通过，实际 Rime `98384` 候选为“组队”，加逗号、句号、0 分别单次交给模拟提交端；焦点失效后不提交，清除组合后无残留。不是 Steam 原生输入实测。
- Chromium 144 可启动，但本机浏览器访问测试服务被策略拒绝（ERR_BLOCKED_BY_ADMINISTRATOR），未运行 DOM/触控回归；新增浏览器测试仍待运行。
- npm registry DNS 不可达（EAI_AGAIN），无法取得锁定的 Decky/Rollup 依赖。没有重新打包 dist，也没有交付可安装版本。不要把原版 dist 与修改后的 src 混装。

## Codex 后续合并要求

1. 在原 M1 工程确认工作区无冲突后应用 `M1-edit.patch`，或者合并本源码包中对应文件。不要直接覆盖 Codex 自己已经修改的模块。
2. 使用原锁文件与项目规定的 Node/pnpm，运行 `pnpm install --frozen-lockfile`、`pnpm build`、`pnpm test` 以及 `node tests/rime-edit.mjs /path/to/t9-runtime`，检查实际浏览器触摸与提示；追加真实游戏模式回归。
3. 特别检查 Steam 原生 `HandleVirtualKeyDown` 单次提交多个 Unicode 字符的真实兼容性（未在 SteamOS 实机验证）。若不支持，基于实测采用安全的分段提交方案，并逐次核验会话；不得自动重试导致重复输入。
4. 未修改 `vgp_onbuttondown/up` 的全量回退策略，因为缺少实际事件 payload 和原生导航输入证据；不要删除回退来冒险。下一步先采集仅含按键 ID/类型的诊断，确认普通按键和关闭/导航按键区别，再精准处理。
5. 未更改 Rime 常驻生命周期、简拼、上屏联想、布局最小尺寸、自由触控穿透或运行时安装流程。这些是独立后续工作，不是本补丁声称解决的功能。
6. 合并并通过自测后再生成新的安装包及版本号，保留旧版作为回退。实机验收仍需一次集中验证。
