# v0.1.2-m1-rc.1 测试报告

首次集中实机验收候选版。基线 `v0.1.1-m1`（`6c57b71`）。插件名仍为 `DeckFloat Keyboard M0`，离线运行时与上一版的归档字节一致。

## 变更范围

| 范围 | 修改与行为 |
| --- | --- |
| Python 安装器和后端 | 运行时查询、安装验证和引擎启动共用完整性检查，要求 `rime-t9`、`shared/t9.schema.yaml`、`shared/build/t9.prism.bin`、`lib/librime.so.1`、`lib/librime-lua.so`，并检查 helper 执行权限。不完整目录和已有数据留在原位。进程退出按后端确认记入诊断。 |
| 自定义键盘 | 单击退格一次。主触指长按 450 毫秒后开始重复，间隔 90 毫秒，引擎忙时跳过重复。释放、触控取消、失焦、切换布局、窗口关闭及卸载停止计时，已在途的删除不再发出新的原生提交。EN 的「⇧」切换大小写，并在本次键盘会话内跨子布局保留状态。 |
| 产品诊断 | 事件 20–23 记录初始化结果与往返耗时、后端确认进程关闭、自动回退原因和原生文字提交结果。诊断只含数字，不写入文字、拼音、候选、目标名称或异常消息。原生接口返回时没有目标游戏的接收回执。 |

[诊断事件表](diagnostics.md) · [变更记录](../CHANGELOG.md) · [第三方许可](../THIRD_PARTY_NOTICES.md)

## 已执行验证

| 环境 | 测试结果 |
| --- | --- |
| macOS，Node 24，pnpm 11.25.0 | 冻结锁文件安装、TypeScript 完整检查和 Rollup 构建通过。20 项 TypeScript、8 项 Python 通过。Python 覆盖五个必要文件逐个缺失、拒绝覆盖旧目录、不完整状态不拉起 helper、关闭或取消后确认进程退出，以及数字诊断字段限制。 |
| macOS Chromium | 1920×1080、1600×900、1280×800 三挡视口通过，合计 150 次模拟唤起和关闭。产品夹具覆盖逐键触控、大小写、单次退格、长按释放、触控取消、窗口和目标失焦、子布局及原生布局切换、关闭、卸载、松手后的迟到响应。确认诊断出现 Rime 成功与缺失、进程关闭、手柄与异常回退、原生提交返回、过期拦截和接口异常。 |
| Decky 编译产物夹具 | 加载、替换及卸载通过。覆盖文件选择参数、取消、错误扩展名、已有运行时与不完整目录提示。 |
| macOS 真实 librime 1.17.0 | 独立浏览器原型连接真实 librime，连续输入、候选翻页、编辑、增键与复位通过。运行时仍有已知 ASCII bindings 与 OpenCC 配置警告。 |
| Debian 12 x86-64（QEMU 用户态），glibc 2.36 | 真实 Rime 编辑 5 项断言通过。普通用户从发布归档安装成功，重复安装保留完整目录，移走 prism 后检测为不完整且保留目录，恢复 prism 后 Rime 启动、读取状态及取消成功。 |
| SteamOS 游戏模式 | 未执行。当前环境没有可用的目标设备。实体触屏、手柄和目标应用输入需按集中清单验收。 |

## 设备边界

手柄回退规则仍仅排除四种电容感应事件，其余实体按键触发原生回退。Rime 仍按九键唤起初始化，实机事件 20 的耗时可用于后续评估复用。Gamescope 触摸穿透、完整 `t9_processor` 支持与本次实机验收的输入用例分别跟踪。

## 复验

```sh
pnpm install --frozen-lockfile
pnpm package
RIME_ICE_CHECKOUT=/path/to/rime-ice LIBRIME_PREFIX=/path/to/librime pnpm test:t9
node tests/rime-edit.mjs /path/to/t9-runtime
```

在 Debian x86-64 上以普通用户进入源码目录，执行 `DECKY_PLUGIN_RUNTIME_DIR="$(mktemp -d)" PYTHONPATH=. python3 -B tests/decky-install-native.py "/path/to/DeckFloat Keyboard M1 Linux x86-64 Rime Runtime.tar.gz"`。三份发行文件各有 SHA-256 校验。安装 ZIP 和开发源码 ZIP 可从独立解包的源码重建。[中文安装与集中验收](m1-rc-device-check.md)
