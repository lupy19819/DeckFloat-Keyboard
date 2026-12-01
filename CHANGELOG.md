## v0.1.37-m1-rc.36

- 单摇杆九键、十字键候选导航、A/B 确认删除、X/Y 语言及字符面板、RB 空格、RT 回车、LB 功能菜单。
- 支持候选展开与翻页、数字符号连续输入、精确英文和混合预测；保留手柄适配与触屏输入。
- 自动化验收通过；掌机及 VR 实机体验待验证。

## v0.1.36-m1-rc.35

- 增加 Steam Deck / InputPlumber 模拟 Deck 及 ASUS Ally X 物理游戏手柄的只读 HIDraw 输入。
- 为已识别的 ASUS/Xbox 兼容手柄增加静默 evdev 的内核状态读取回退；显示设备、报告与权限计数，不记录操作内容。
- 保留原有九键与原生回退，未进行实机兼容认证。

## v0.1.35-m1-rc.34

- 新增普通用户权限的 Linux 双摇杆手柄读取适配器，保留 Steam 与浏览器输入回退；首次拨动摇杆选择活动设备，回中后开始输入。
- 保留批量输入的按下/释放顺序与事件时间，修复 R3 映射、Xbox 与 InputPlumber 虚拟设备的 X/Y 映射；无可用输入通道时有界恢复原生键盘。
- 本版为 SteamOS 掌机体验测试候选版；尚未经过 ROG Xbox Ally X 实机验收，不宣称其他掌机或 Frame 原生兼容。

## v0.1.34-m1-rc.33

- Steam 原生手柄状态输入适配及回归测试。

## v0.1.33-m1-rc.32

- 插件级中英文配置及界面本地化；英文免中文运行时。

## v0.1.32-m1-rc.31

- 触屏九键复用英文预测引擎，保留英文全键盘精确输入入口。

## v0.1.31-m1-rc.30

- 修复数字双手交替输入的右侧锁定；优化英文词频与前缀候选排序；扩展完整交互回归。

## v0.1.30-m1-rc.29

- 手柄原生交互统一：传统九键、空闲符号、英文预测与精确字母、短/长按语言数字切换、固定右侧 0。

## v0.1.29-m1-rc.28

- 手柄连续编码排队、拼音消歧、英文精确字符、数字及符号输入；保持原有 ABXY 定义。新增模拟端到端测试。

## v0.1.28-m1-rc.27

- 手柄候选组翻页，支持完整 16 个 Rime 页内候选；增加全部位置可达性及模拟集成回归测试。

## v0.1.27-m1-rc.26

- 新增可选手柄原生输入模式，共用现有 Rime 中文九键语言包、用户词频及 Steam 文字提交接口。保留原生和触屏九键模式；旧设置不变。
- Experimental dual-stick controller mode. Existing keyboard modes, resources and updater preserved. SteamOS device input compatibility is not yet verified.

## v0.1.13-m1-rc.12

- First-party language resource catalog, online install/update, progress and protected uninstall; retain legacy runtime and personal data.

## v0.1.12-m1-rc.11

- Explicit verified CA context for GitHub HTTPS and redacted network diagnostics.

## v0.1.11-m1-rc.10

- Sanitize system OpenSSL subprocess environment and expose redacted credential failure stages.

## v0.1.10-m1-rc.9

- Replace controlled credential TextField with a scoped, visually masked native input; test silent paste and cleanup.

## v0.1.9-m1-rc.8

- Fix credential panel focus and native paste feedback; temporarily restore native keyboard during authorization.

## v0.1.8-m1-rc.7

## 中文

- 中文九键空闲时可直接输入 /，数字页增加 / 和反斜杠，符号页支持三组中英文符号。
- 键盘顶栏增加原生粘贴入口；游戏内使用 Steam 输入接口，实际游戏兼容性待验证。
- 插件内可粘贴、验证和保存 GitHub 只读 Token，无需终端（需要客户端支持 WebCrypto 及系统 OpenSSL）。
- 不增加局域网服务，不读取或保存剪贴板历史，不改变中文词库和布局存储。

## English

- Slash shortcut and expanded symbol layouts.
- Native paste action; in-game compatibility remains to be verified.
- In-plugin encrypted GitHub credential import; no plaintext RPC fallback.
- No LAN service or clipboard history. Existing language pack and layout storage unchanged.

## v0.1.7-m1-rc.6

## 中文

- 设置面板按基础设置、语言与输入、软件更新、高级设置分组；始终显示当前版本。
- 修复重复安装请求和取消确认后无法重试的问题；区分检查、下载、Decky 确认和安装状态。
- 区分网络、授权、校验失败及新版安装包未就绪，增加私有仓库授权和手动恢复说明。
- 九键输入、语言包格式和现有布局存储保持不变。本版仍为测试版，真实掌机覆盖安装待验收。

## English

- Grouped settings and always-visible installed version.
- Guarded update state transitions, retry after closing the native dialog, clear errors and recovery guidance.
- Existing keyboard, language-pack format and layout storage unchanged. Device installation remains to be verified.

## v0.1.6-m1-rc.5

- User-initiated GitHub release checks, validated downloads and Decky confirmation.
- Private repository read-only credential support; no automatic installation.

# v0.1.5-m1-rc.4

- 优先挂载九键，短时安全等待和原生回退，降低唤起闪现。
- 正常关闭后最多缓存 Rime 30 秒，清空组合并隔离会话。
- 增加版本化语言包注册与 RPC；旧运行时及布局兼容。

# v0.1.4-m1-rc.3

- 中文九键采用固定三列核心键、左侧复用标点/拼音区、右侧编辑键，底部模式/空格，候选展开复用键盘区域。
- 新增明确回车与拼音撤销逻辑，标准 QWERTY 排列；布局编辑不覆盖按键。
- 中文面板最小 300×272 CSS px，默认 320×280；保留用户旧尺寸。旧运行时兼容。

# 变更日志

## 0.1.3-m1-rc.2 · 2026-11-30

- 首次实机反馈修复候选版；保留旧运行时和插件安装 ID。
- 实际输入目标身份核验取代通知即清空；仍阻止跨目标、失效会话提交。
- 自定义九键显示时拦截本地原生导航按钮事件，不自动切回原生。
- 编辑工具栏与输入按键分离，缩小最小宽度，新增拼音候选条和撤锁。
- 复用原有 Rime 词库与 helper，通过本地 Lua 拼音锁定适配；支持简拼展开。
- 可信指针按下/抬起直接处理，避免触摸合成 click 丢失和重复输入。
- 支持浏览器追加 .tar 的未改动归档，保留原 SHA-256 校验。

## 0.1.2-m1-rc.1 · 2026-11-30

- 首次实机验收候选版。运行时就绪、安装和启动均检查五个必要文件及 helper 执行权限，保留原有目录和用户数据。
- 增加自定义键盘长按连续删除及英文大小写切换。释放、取消、失焦、换布局、关闭和卸载结束重复删除。
- 增加数字诊断，覆盖 Rime 初始化耗时及结果、已确认的进程关闭、产品回退原因和 Steam 文字调用结果。

## 0.1.1-m1 · 2026-11-30

- 合并协作版输入编辑模块。标点和字面数字按可见候选规则提交，保护未确认拼音，异步返回与提交前再检查目标。
- 区分 Steam 的感应触碰事件与实际按钮动作。方向、取消、确认等按原生处理，回退无需重放事件。
- 九键初始化期间的关闭、回退与卸载可取消对应请求。旧会话不能关掉新会话。
- 增加逐键中心命中检查，覆盖原生网格及自定义主要按钮。在编辑模式退出、布局变化和视口变化后检查，遮挡时恢复原生。
- 在 Decky 面板中增加离线运行时安装，校验已发布归档、事务式写入，保留已有安装。

## 0.1.0-m1 · 2026-11-29

- 在原生模态会话中加入持久化位置、独立宽高和默认布局恢复。
- 接入本地 Rime helper 和九键候选，支持中英、数字、符号与原生切换。
- 将拖动和两轴调整放入编辑模式，保留内部 M0 诊断。
- 增加离线运行时暂存、M1 模拟集成和真实 Rime 词频质量测试。

## 0.0.2-m0 · 2026-11-29

- 增加独立的内联背景与 Positioner 试验，保留原生合成和输入会话。
- 增加 opt-in 本地诊断、Steam 构建号、定长日志和手动导出。
- 强化原生会话重挂载、窗口切换、挂起和卸载回退。
- 增加真实 librime 的独立九键触控原型及自动化测试。
- 分开打包 Decky 安装 ZIP 与可复现开发源码 ZIP。

## 0.0.1-m0 · 2026-11-29

- Decky 前端实验包，默认关闭三个独立的原生键盘探针。
- 原生按键面板的会话级定位、缩放、边界约束和自动撤销。
- Steam 窗口触摸路径与焦点观测，以及双步骤固定 Unicode 手动提交。
- 两份 Valve Deck Stable 发布包静态核验、固定版本上游审计和独立 librime T9 本地验证。
