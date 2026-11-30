## 中文

- 修复关闭九键时原生键盘可能短暂闪现：Steam 报告关闭后，自定义键盘立即退出，原生网格保持隐藏直至 DOM 移除或下一次原生唤起。
- 主动回退原生、设置切换、停用插件仍立即恢复原生样式；无常驻轮询。
- 保留 RC16 已有布局、透明度和避让逻辑及语言资源。
- 浏览器逐帧模拟关闭和同节点重开，实际 SteamOS 动画仍待验证。

## English

- Prevent native keyboard flash during custom keyboard dismissal while the closed native grid remains mounted. Clear suppression on removal or reopening; intentional native fallback remains immediate.
- Preserve RC16 layout and language resources. Frame-based browser regression does not replace hardware validation.
