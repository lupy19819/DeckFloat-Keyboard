## 中文

- 修复 RC13 九键浮窗下方可能残留 Steam 原生全宽深色背景的问题：独立识别 Positioner、普通、Standalone、Modal 键盘容器及背景节点，适配嵌套和动态替换。
- 仅处理已识别的键盘专属区域，不隐藏侧栏或全局对话框。关闭、原生回退时恢复样式。
- 保留 RC13 半透明、自动避让和输入会话功能；中文资源 v1 无需重装。
- 浏览器夹具覆盖已识别容器，不代表 SteamOS 合成层已实机验证。

## English

- Fix residual full-width native keyboard backdrop by recognizing keyboard-specific surfaces and nested/replaced glass nodes. Restore native styling on close and fallback.
- Preserve RC13 input and appearance behavior; existing Chinese resource v1 remains compatible. Hardware compositing has not been independently verified.
