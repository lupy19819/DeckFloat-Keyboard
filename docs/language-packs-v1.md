# DeckFloat 语言包接口 v1（RC.4）

目标是一个悬浮键盘框架、多语言输入方案，不为每个语言单独创建 Decky 插件。RC.4 只注册原生模式和已经实现的简体中文九键；没有发布其他语言包，也没有实现下载商店。

## 注册与选择

前端 `src/product/languages.ts` 定义 `LanguagePack` 和只读 `languagePacks`，每项包括 `id`, `apiVersion`, `locale`, `label`, `layout`, `engine`, `requiresRuntime`。`packForLayout(layout, preferred)` 先检查明确选择的 ID 与布局兼容，再使用对应默认方案。现有设置版本、布局和位置尺寸保留；`packId` 是新增可选字段，旧设置按 layout 迁移解析。

| ID | locale | layout | engine | 运行时 |
|---|---|---|---|---|
| steam-native | und | native | steam | 无；使用 Steam 已选择的语言 |
| zh-Hans-t9 | zh-Hans | t9 | rime-t9 | 现有 x86-64 Rime/雾凇拼音运行时 |

`und` 表示委托给 Steam，而非一种单独的语言。当前 EN、数字、符号是中文九键面板附带的布局，不是新语言包。设置页显示正在使用的方案；现有中文九键开关保留。不会自动判断玩家的国籍、地区，不会自动下载安装语言。

## 后端协议

`py_modules/language_packs.py` 定义可信注册表，包含 ID、版本、locale、engine 和数据目录。只接受注册的 ID；不把 ID 作为文件路径、命令或动态 import。当前只有 zh-Hans-t9 使用 Rime RPC；原生模式不启动该引擎。外部包不允许仅修改清单就执行任意 Python、Lua 或 JS。

- `runtime_info(pack_id)`：检查指定包的运行时状态。
- `runtime_install(path, pack_id)`：使用该包对应的可信安装器；当前仍使用固定 SHA-256 校验的原归档。
- `ime_open(learning, owner, pack_id)`：解析语言包，创建输入会话，返回独立 token。
- `ime_action(token, command)`：调用当前绑定引擎的有限命令集合，未注册包/无效会话不接受输入。
- `ime_close(token, keep_warm=False)`：关闭会话，可在满足清空条件后短时复用进程。
- `ime_purge_idle()`：释放空闲缓存，不干扰有效会话。

为了兼容历史调用，前三个带 pack_id 的 RPC 默认使用 zh-Hans-t9。运行时与数据仍在 `t9-runtime`、`t9-private-rc2`、`t9-learning-rc2`，不要求重新下载，不改动既有词频。缓存复用需要同一 runtime、学习设置和包 ID；每次新会话重新发 token。

## 扩展新语言时的约束

新增语言需同时实现布局（可复用或新增）、引擎适配器、候选/组合规则、提交及编辑测试、该包资源清单、可信校验以及独立词频目录。当前 `layout` 和 `engine` 枚举是已实现的范围，新增类型需要明确扩展，不是热加载脚本。不要把日语假名转换、韩语组合、RTL 或拼音消歧假设成只换词库即可。以后引擎二进制与语言资源拆分、独立包更新/下载、语言管理 UI 和按系统语言推荐，均另立开发阶段。
