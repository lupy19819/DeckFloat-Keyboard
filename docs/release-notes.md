## 中文

- 九键键盘背景分层半透明，20%～100% 不透明度，可在 Decky 设置中调整。
- 左右侧栏碰撞避让，侧栏关闭后恢复保存的位置，不改写布局。
- 普通输入框切换保留候选；可识别的独立 Steam 键盘窗口共用 Rime 会话；侧栏合法文本框可用中英文输入。
- 异步提交保护：目标变化后不自动上屏，保留待确认文字。窗口切换保留窗口 900ms，超时释放。
- 沿用 RC12 中文资源 v1，无需重新安装语言包。
- 自动化验证采用 Chromium 双文档与模拟 Steam 管理器；未在真实 SteamOS 游戏模式验证窗口合成或侧栏识别。

## English

- Layered adjustable opacity for the custom keyboard; collision-aware sidebar avoidance.
- Preserve composition across normal focus changes and recognized native keyboard views. Fence delayed commits and expire detached sessions after 900 ms.
- Existing Chinese resource v1 remains compatible. Chromium fixtures simulate Steam windows; physical SteamOS validation is still outstanding.
