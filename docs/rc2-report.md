# DeckFloat Keyboard RC.2 修复与安装说明

版本：v0.1.3-m1-rc.2。基线为用户上传的 v0.1.2-m1-rc.1，保留其安装标识 `DeckFloat Keyboard M0`、设置键、运行时归档和 SHA-256 校验。不需要重新下载或安装已经就绪的 Rime runtime。

## 修复范围

| 实机问题 | 本轮实现 | 验证边界 |
| --- | --- | --- |
| 自动清空未上屏组合 | 将通知与接收目标身份分开；同一 DOM 目标的元数据变动不再清空；提交时仍核验实时焦点、回调、会话。短暂丢失活动窗口时等待最多 150ms；明确关闭、组件重挂载、实际目标改变仍撤销会话。 | 三档浏览器夹具，包含实际 Rime 与连续重复通知；960×540 档连续 15 秒保留输入。尚无实际设备诊断，不能保证已涵盖每种 Steam 私有事件。 |
| 手柄按键自动回退 | 自定义面板可见时在 Steam 键盘导航子树捕获非感应按键事件，阻止隐藏原生网格响应。保留系统级快捷键、原生选择及故障回退。 | 浏览器事件模拟，不能保证所有实体键在真实 CEF/Steam 输入链路中都经同一子树。不是新增完整手柄导航。 |
| 拼音歧义 | 根据现有词库字表生成 414 个音节索引。拼音条允许锁定完整音节、首字母及简拼展开。Python 将受限命令转为已有 Rime helper 可处理的内部序列，专用 Lua processor 写入当前 Rime 组合输入。候选仍由真实 Rime 生成；不硬编码词组。撤锁支持回到上一个锁定前的组合（继续编辑后历史重置）。 | 44→ge'4→ge'ge→哥哥、4343→ge'43→ge'ge，实际引擎及浏览器联动通过。并非完整移植 t9_processor，也未达到成熟商业输入法的全部简拼/联想能力。 |
| 编辑控件遮挡 | 编辑工具栏替代自定义模式栏，非覆盖式布局；原生编辑工具栏在键盘下方，预留 40px；编辑模式也执行按键中心审查。中文最小 300×332 CSS px、默认 336×348，旧尺寸按新最小值约束。新增拼音行，最小高度比 RC.1 大。 | 三档视口、DPR 2/1.5/1 的真 Chromium 按键矩形和中心触控测试通过；真实 Steam 样式尚未核对。 |
| 触摸合成点击丢失 | 以可信主指针的按下/抬起与位置校验触发按键；不再依赖合成 click 的 detail。触控取消和拖动不触发输入。 | Chromium 144 实际观察到触摸序列有时缺少 click；修复后触控、连续输入及长按删除回归通过。 |
| 下载额外 .tar 后缀 | 文件选择器允许 gz 和 tar，接受 .tar.gz 或 .tar.gz.tar；归档仍必须通过原始 SHA-256。 | 普通 Linux 用户实际安装同内容的 .tar.gz.tar 通过。真正解压后的纯 tar 不接受。 |

旧词频数据保持不动。为避免覆盖 RC.1 的 Rime 配置，RC.2 使用 `t9-private-rc2` / `t9-learning-rc2` 独立目录，词频历史暂不迁移。默认仍关闭本地词频学习。没有修改游戏程序或系统文件，没有外部网络输入、自动发送聊天、额外权限。Rime Lua 只写入插件 data 的独立目录。

## 本次实际执行

- TypeScript：24 项（原 20、新 4），全部通过；前端产品/探针及其依赖严格类型检查通过。
- Python：8 项，全部通过。
- 真 Rime 原有输入编辑测试：5 项断言通过，含标点、数字、失效后端返回保护和重置。
- 真 Rime＋Python 后端＋Chromium 144（无 HTTP 的模拟 Steam 文本/游戏窗口）：960×540 DPR2、1280×720 DPR1.5、1920×1080 DPR1 全通过。验证 44 锁定/撤锁/提交哥哥、15 秒重复通知、暂时失焦、切换输入框、密码拒绝提交、模拟 gamepad、英文大小写、长按删除释放、所有主要键中心命中、位置与宽高、重新打开记忆、模拟游戏窗口提交和卸载恢复。
- Decky bundle 模拟加载、替换、卸载与文件选择器通过。
- Linux 普通用户：旧归档（附加 .tar 名称）真实安装、重复安装、必要文件缺失检测、实际 Rime 启动/取消、真实 backend 中文提交返回通过。

## 构建说明

当前环境无法访问 npm / GitHub，不声称完成原锁文件的联网依赖安装或完整 Rollup 构建。使用本机 Node 22、TypeScript（实际版本见构建输出）和 RC.1 已打包的 Decky API 1.1.3 桥，通过 `scripts/build-offline.mjs` 将全部 16 个前端工程模块编译并封装成单个 ESM 文件。依赖映射继续使用原本的 DFL、SP_REACT、SP_JSX 及 Decky loader 接入，不新增运行依赖。提供 indexed source map 与源码。原始 pnpm/Rollup 配置和锁文件保留。

```sh
node scripts/build-offline.mjs
node --check dist/index.js
node --experimental-strip-types --test tests/unit.test.ts tests/edit.test.ts tests/spelling.test.ts
python3 -B -m unittest discover -s tests -p 'test_*.py'
node tests/bundle.mjs
DF_VIEWPORT=960 CHROME_PATH=/usr/bin/chromium node tests/rc2-browser.mjs /path/to/t9-runtime
DF_VIEWPORT=1280 CHROME_PATH=/usr/bin/chromium node tests/rc2-browser.mjs /path/to/t9-runtime
DF_VIEWPORT=1920 CHROME_PATH=/usr/bin/chromium node tests/rc2-browser.mjs /path/to/t9-runtime
python3 scripts/package.py
```

无 HTTP 浏览器测试使用环境中可用的 Playwright 1.57 驱动；不等同于原先 1.58.2 的完整浏览器套件。旧版完整 HTTP 浏览器套件未复跑（浏览器网络访问受策略阻止）；已更新与本轮行为冲突的主要断言，但其完整结果仍待复测。

## 目标机更新步骤

1. 关闭已打开的键盘。通过 Decky 开发者选项从 ZIP 安装 RC.2，直接覆盖 RC.1。外部文件名可以改为 `DeckFloat_RC2.zip`；内部目录及插件名保持原 ID。
2. 不需要安装第二份 Rime 运行时。打开 DeckFloat，确认启用、中文九键已开启。编辑位置及尺寸开启时顶栏显示三个布局控件，退出编辑后正常模式栏恢复。必要时恢复默认布局。
3. 在游戏模式 Steam 搜索框正常输入：44 → 拼音条的 ge → 哥哥。如果没有立即出现，可再次选 ge。拼音条和词候选条可横向浏览；可用撤锁回退。
4. 只有实际设备上的输入接收、短暂停顿、真实手柄按键不回退及关闭键盘后操作恢复，才能确认实机反馈修复。不要用模拟测试替代此验收。若仍自动清空，保留当次现成诊断即可，避免反复复现。

## 不在本轮承诺范围

Gamescope 非模态触摸穿透、真正的手柄全导航键盘、完整成熟中文联想、Steam/Proton 目标端回执、正式发布级稳定性。未在真实 SteamOS 设备中运行 RC.2。
