## 中文

- GitHub HTTPS 请求显式加载系统及可用 certifi CA 证书，避免 Decky 环境的无效证书路径。
- 授权网络错误细分为证书、TLS、DNS、超时、连接、代理、HTTP 和响应格式。
- 保留 TLS 证书和主机名验证，不使用不可信代理、不修改系统环境。
- 网络错误不会覆盖现有授权；实机网络连通性仍需确认。

## English

- Explicitly load trusted CA bundles for GitHub HTTPS requests.
- Distinguish network failure stages while retaining TLS and hostname verification.
- Preserve existing credentials on network failures.
