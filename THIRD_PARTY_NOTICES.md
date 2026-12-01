# 第三方声明

- Decky Plugin Template `b75c4e98065dd05e8edf29b38c5b8766bdf1687d`，BSD-3-Clause。沿用 `rollup.config.js` 和插件构建约定，根目录 LICENSE 保留 Steam Deck Homebrew 和模板原版权声明。[固定源码](https://github.com/SteamDeckHomebrew/decky-plugin-template/tree/b75c4e98065dd05e8edf29b38c5b8766bdf1687d)
- `@decky/api@1.1.3`，包内 LICENSE 为 LGPL v2.1。精确版本与完整性见 `pnpm-lock.yaml`，安装 ZIP 的 `third-party/decky-api/` 含包内对应 TypeScript 源和许可证。Rollup 将所用部分编进前端，ZIP 附工程前端源码与配置可重新构建或替换该依赖。[版本包](https://registry.npmjs.org/@decky/api/-/api-1.1.3.tgz)
- `@decky/ui@4.11.0` 的包内许可证为 LGPL v2.1。构建将其映射为 Decky 运行时的 DFL 对象。React 的运行时由 Steam/Decky 提供。构建/测试工具的版本见锁文件。
- 本地 Rime 对照实验使用 BSD-3-Clause 的 librime 1.17.0，Homebrew 同时提供 librime-lua 等插件。脚本从固定的 rime-ice GPL-3.0-only 提交取样，临时目录仅用于离线实验。安装 ZIP 含前端工程与本地诊断导出器。Rime 引擎、插件、字典、OpenCC 素材、上游样式和 Valve 客户端素材均未进入 ZIP。
- 其他上游项目只用于静态参考，文件及授权范围见 [上游调查](docs/upstream-audit.md)。
- M1 的九键 helper 与 Python 后端为本项目源码。离线暂存流程使用构建环境的 librime、librime-lua 和动态依赖，词库取经核对的 rime-ice 固定提交。Xime 与 Hamster 仅作源码调查。主交付 ZIP 中没有这些第三方输入引擎二进制及词库。
- M1 单独的本地运行时归档含 rime-ice 固定源码与词库许可证、Debian 12 库许可和来源清单。归档适用于本地验收。
- RC.2 的拼音音节清单与排序取自同一 rime-ice 版本的 `8105.dict.yaml`，保留原始数据、GPL-3.0-only 许可及再生成脚本 `scripts/generate-syllables.py`。拼音数据的上游许可不因项目代码许可而改变。该数据不是中文词组的替代词库；实际候选仍由原有 Rime 引擎生成。
- RC.2 离线构建备用脚本复用 RC.1 已打包的 @decky/api 1.1.3 接入桥；原许可证及对应源码仍随包提供。未执行联网 Rollup 构建。


## English frequency data

`src/product/english-words.ts` contains 46717 unique ASCII-letter-only entries filtered from [FrequencyWords 2018 English 50k](https://github.com/hermitdave/FrequencyWords/blob/525f9b560de45753a5ea01069454e72e9aa541c6/content/2018/en/en_50k.txt), by Hermit Dave, derived from OpenSubtitles. Original frequency order retained; original occurrence counts retained; other tokens removed. The data and its adapted list are licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). This applies to the data, not the independently authored plugin code. Source and license remain in the distributed notices. No external request is required at runtime.
