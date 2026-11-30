## 中文

- 授权录入改用不受 React 控制的独立输入框，兼容 Steam 原生粘贴。
- 输入框以圆点遮挡显示；只观察本地状态，不监听其他输入框或保存剪贴板历史。
- 验证授权仍走 RSA-OAEP 加密，不通过明文 RPC 传输。
- 新增静默写入、粘贴事件、beforeinput、其他输入框隔离及关闭清理测试。
- 实际 SteamOS 粘贴仍待实机确认。

## English

- Use an uncontrolled, visually masked credential entry with scoped native paste handling.
- Preserve encrypted credential RPC; no clipboard monitoring outside the credential field.
- Add browser coverage for silent native insertion, paste events, focus isolation and cleanup.
