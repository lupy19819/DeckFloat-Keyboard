# DeckFloat Keyboard

SteamOS 游戏模式原生键盘增强。当前版本为 `v0.1.5-m1-rc.4`，唤起流程及语言包接口候选版。[RC.4 变更与验证说明](docs/rc4-report.md) · [语言包接口](docs/language-packs-v1.md)

## 安装与使用

1. 在 Decky 设置 → 开发者 → 从 ZIP 安装，选择 **DeckFloat Keyboard M0.zip**。插件保留原安装标识，可覆盖更新。首次安装功能关闭。
2. 在 Decky 打开「启用 DeckFloat 键盘」。关闭 Decky 菜单后，用原生快捷键唤起键盘。开启「编辑位置及尺寸」后，使用独立编辑工具栏中的拖动、调宽和调高控件。关闭编辑模式收起控件。位置及尺寸为原生和九键分别保存。「恢复默认布局」重置这两组设置。
3. 要使用「中文九键」，先准备下文的离线运行时。等待本地引擎后，按数字输入、触摸候选上屏。拼音条可横向浏览，点选音节锁定，撤锁可返回上一组合。上栏可切换中文、EN、数字、符号或原生键盘。英文用「⇧」切换大小写，长按「⌫」连续删除。保留原生关闭、取消与聊天发送操作。默认不学习用户词频。
4. 需要日志时打开「内部诊断」，原 M0 的 A/B/C/D 及诊断导出仍可用。A 或 C 开启时暂停 M1 面板，避免互相干扰。日志默认由手动开启采集，手动导出至插件 runtime data 下的 `diagnostics.json`。[诊断格式](docs/diagnostics.md)
5. 在 Decky 中关闭功能或卸载后，按原生方式重新唤起。若菜单不可用，关闭键盘并重启游戏模式，必要时在桌面模式将该插件从 Decky 插件目录移出。布局设置位于 Steam 页面该插件的专用键，位于 data 的离线运行时和用户词频可在关闭功能后移出。

## 九键离线运行时

先把 **DeckFloat Keyboard M1 Linux x86-64 Rime Runtime.tar.gz** 复制到掌机的用户目录。打开 DeckFloat 设置，点击「安装离线九键运行时」，选择这份 `.tar.gz`（若浏览器仅追加 `.tar` 且文件内容未变，也可直接选择）。插件会校验、暂存并安装。已有运行时保留，可直接使用。安装完成后关闭 Decky 菜单，重新唤起键盘。

若当前 Decky 版本没有可用的文件选择器，可手动将归档中的 `t9-runtime` 整目录放到插件的 Decky data 目录，默认为 `~/homebrew/data/DeckFloat Keyboard M0/`，并保留 `rime-t9` 的执行权限。若目的是重新安装或修复不完整目录，先关闭九键，将旧 `t9-runtime` 移到别处留作恢复，再安装。归档在 Debian 12 glibc 2.36 上构建，实际 SteamOS 兼容性待实机验证。

从源码重建运行时需使用 glibc x86-64 Linux。需要 C 编译器、pkg-config、librime 开发包、对应版本的 librime-lua 动态模块、binutils、Git、Python 3、file 和 ripgrep。先在可信构建环境准备这些依赖和固定 rime-ice。

```sh
git clone https://github.com/iDvel/rime-ice.git ../rime-ice
git -C ../rime-ice checkout 927e1cf1d3eeb9bf4be85e3f684dba4dd485b6f6
scripts/stage-linux-rime.sh ../rime-ice ./stage-m1
```

如探测不到 Lua 模块，使用 `RIME_LUA_SO` 向脚本提供与本机 librime ABI 匹配的路径。脚本会编译、收集私有动态依赖并执行 Rime 协议回归。把整个生成的 `t9-runtime` 目录复制到该插件的 Decky data 目录，默认为 `~/homebrew/data/DeckFloat Keyboard M0/t9-runtime`，保留 `rime-t9` 的执行权限。目标机无需安装系统包。运行时单独交付，Decky ZIP 单独安装时可使用原生布局增强。[M1 架构与分发范围](docs/m1-architecture.md)

## 开发、测试与交付

开发源码 ZIP 具备项目锁文件、构建与打包脚本、Decky 浏览器测试夹具和独立九键原型。

```sh
pnpm install --frozen-lockfile
pnpm package
scripts/run-rime-probe.sh ../rime-ice /opt/homebrew/opt/librime
RIME_ICE_CHECKOUT=../rime-ice LIBRIME_PREFIX=/opt/homebrew/opt/librime pnpm test:t9
```

原始 Rollup 工具链需要 Node 24、pnpm 11.25.0、Python 3 和 Chromium。RC.2 的离线构建及无 HTTP 浏览器测试见本轮报告。macOS 默认使用 Google Chrome。可用 `CHROME_PATH` 指定浏览器，或运行 `pnpm exec playwright-core install chromium`。Linux 通过 pkg-config 提供 Rime 时省略 Homebrew 路径。独立原型仍可用 `scripts/run-t9-prototype.sh ../rime-ice /opt/homebrew/opt/librime` 启动。

- [首次实机验收候选版测试报告](docs/m1-rc-test-report.md) · [M1.1 合并与测试报告](docs/m1.1-integration-report.md) · [M1 历史测试报告](docs/m1-test-report.md)
- [M0 技术调查与探针记录](docs/follow-up-report.md) · [Gamescope 路由证据](docs/floating-routing.md)
- [第三方许可](THIRD_PARTY_NOTICES.md)
