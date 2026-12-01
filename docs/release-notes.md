## RC36 — 单摇杆交互测试版 / Single-stick interaction preview

中文：
- 左摇杆＋LT 输入九键编码；十字键左右浏览候选词，上下浏览拼音；A 确认，B 删除或返回。
- X 切换中英文（英文配置下切换 T9/ABC）；Y 打开数字、符号、精确英文面板，十字键导航、A 输入、B 删除、Y 返回；LB 功能菜单；RB 空格；RT 回车。
- 候选词支持紧凑栏、展开和跨页浏览；保留英文预测、精确字母补充、粘贴及触屏输入。
- 保留 RC35 手柄输入适配与原生回退；防止过期候选、误发送及删除跨越组合文字边界。
- 自动化验收：76 项 TypeScript 单元测试、36 项 Python 测试、浏览器回归、真实 Rime 运行时与打包均通过（develop e2b81be）。新版掌机与 VR 实机交互尚待验证；无需额外安装语言包。

English:
- Left stick + LT for T9 codes; D-pad for word/pinyin navigation; A confirms, B deletes or returns.
- X switches language (T9/ABC in English-only profile); Y opens number/symbol/exact ABC layouts; LB utilities, RB space, RT enter.
- Compact/expanded candidates, paging, mixed English prediction, exact letters, paste and existing touch input.
- Existing RC35 input transports and native fallback are preserved. Guards prevent stale candidate confirmation and accidental submission.
- Automated tests and real Rime checks passed on develop e2b81be; physical handheld and VR interaction validation remains pending. Existing language resources remain compatible.
