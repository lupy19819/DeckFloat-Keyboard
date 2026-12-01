## RC34 · Linux controller input test

- Added a read-only, non-root evdev controller adapter. Existing Steam and browser fallbacks remain available.
- Move either stick once, release both sticks and all buttons, then type. If no input source becomes available, the native keyboard is restored after a bounded wait.
- Preserved Chinese/English T9, exact input, numeric/symbol layouts and existing runtime resources. No system input configuration or Steam files are modified.
- Corrected controller mapping and buffered event timestamps. This is a handheld test candidate, not hardware compatibility certification. Steam Frame native and HIDraw support are deferred.

## 中文

- 新增 Linux 只读手柄输入通道，无需 root、不修改 Steam 或 InputPlumber 配置。
- 打开手柄九键后先拨动摇杆，再松开回中；检测不到可用输入时自动恢复原生键盘。
- 保留现有中英文、数字、符号及词库资源，本版专注于 SteamOS 掌机体验测试。
- 尚未验证 ROG 实机，不代表 Steam Deck、联想或 Frame 已完成适配。
