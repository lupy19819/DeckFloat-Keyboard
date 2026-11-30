## 中文

- 修复 Decky Loader 打包的动态库环境可能干扰系统 OpenSSL 的问题，仅清理子进程环境。
- 将授权失败区分为密钥生成、加密、RPC、解密、GitHub 验证和本地写入阶段。
- 验证失败时保留遮挡的输入内容供主动重试；成功或离开页面时清空。
- 不放宽权限、不增加 root 权限、不通过明文 RPC 传输 Token。
- 真实掌机上的具体失败根因仍需验证。

## English

- Isolate system OpenSSL from Decky's frozen library environment.
- Distinguish credential error stages without leaking secrets.
- Retain masked input on failure for explicit retry; clear on success or unmount.
