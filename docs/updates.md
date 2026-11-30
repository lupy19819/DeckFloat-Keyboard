# RC.6 · Updates

Open DeckFloat in the Quick Access menu, press 检查更新, review the release and press 下载并安装. Decky opens its own confirmation; the plugin never installs silently. Only repository releases with a newer recognized version, exactly one uploaded `DeckFloat.zip`, and a GitHub SHA-256 digest are eligible. A release is rechecked before downloading. The archive's hash, size, paths, plugin identity and version are validated. The loader receives the same SHA-256 and a local file URL.

Private repository: create a fine-grained GitHub token restricted to DeckFloat-Keyboard, Contents: read-only (Metadata read is implicit). In SteamOS Konsole (bash), as your normal user, run:

```bash
install -d -m 700 "$HOME/.config/deckfloat"
(umask 077; read -rsp 'Read-only GitHub token: ' token; printf '\n'; printf '%s\n' "$token" > "$HOME/.config/deckfloat/github-token"; chmod 600 "$HOME/.config/deckfloat/github-token")
```

Never share the token. No token is required after the repository becomes public; remove the local file and revoke the private token. The token is not passed through frontend RPC or stored in the repository. The updater only contacts GitHub when requested. The fixed source is `lupy19819/DeckFloat-Keyboard`. No runtime or language pack is updated by this workflow.

A tagged release must match `package.json` exactly (e.g. `v0.1.6-m1-rc.5`), include a compiled installation ZIP named `DeckFloat.zip`, and be non-draft. `.github/workflows/release.yml` is intended to build/test/package and create the release on version tag pushes or pushes to a matching `release/v...` branch. A manual run on a normal development branch builds/tests but does not publish. Decky's loader-level installation route is an internal interface, so an incompatible loader fails closed; manual ZIP install remains available.

RC.6 keeps the selected release until the user closes the native confirmation and chooses to return. Native install start/finish events are observed, but a finish event is not proof of success. Reopen the plugin and check its actual running version. If Decky cannot load the new version, download the previous release ZIP and install it through Decky's developer menu. The loader does not provide an atomic rollback or a public cancellation callback. Stable builds exclude preview releases; preview builds may see newer previews. All checks are user-triggered.

RC.7: in Software Update, enable Configure GitHub read-only authorization, paste the fine-grained token into the masked input, and validate/save. Only encrypted credentials cross the Decky RPC boundary. A successful verification is required before replacing the local token. If secure WebCrypto or OpenSSL is unavailable use the original terminal method. Never submit the token to a game or chat.
