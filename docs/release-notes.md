## 中文

- 修复点击收起键盘时可能穿透到底层界面：保持原生输入表面至触摸及兼容 click 结束，消费该次点击后再隐藏；对不生成 click 的 CEF 保留有界兜底。
- 不引入持续遮挡层；下一次独立点击正常通过。关闭仍不提交回车、不改变已上屏文字。
- 保留 RC24 候选布局、翻页、拼音纠错、几何调整与完成操作。真实 SteamOS 触控路由仍需实机确认。

## English

- Prevent dismiss tap from reaching the underlying UI by draining the gesture and compatibility click before native hide; bounded fallback for CEF without click.
- No persistent overlay or changes to normal input. Preserve RC24 candidate and geometry improvements.
