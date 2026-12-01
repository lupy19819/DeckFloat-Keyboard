## 中文

- 手柄模式连续 LT 编码进入原有串行输入队列；忙碌期间不排队候选确认，防止旧候选误选。队列有 24 项上限，输入目标改变时取消旧请求。
- 十字键左进入拼音消歧（英文时切换大小写），右循环中文、英文精确输入、数字、符号；LT 选组，RT 确认字母或符号。共用现有拼音及符号资源。X 仍返回触屏九键。
- 英文为精确字符输入，不是英文 T9 预测。真实 SteamOS 手柄接管待验证。

## English

- Queue rapid LT code strokes without queuing stale candidate confirmations. Reuse the shared serialized IME and target guard.
- D-pad left: spelling or English case; right: cycle Chinese, exact English, digits, symbols. LT selects a group, RT confirms a literal. X returns to touch mode. SteamOS device capture unverified.
