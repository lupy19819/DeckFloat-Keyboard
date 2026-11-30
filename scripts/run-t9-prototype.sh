#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
ice="$(cd "${1:?usage: scripts/run-t9-prototype.sh RIME_ICE_CHECKOUT [LIBRIME_PREFIX] [PORT]}" && pwd)"
source "$root/scripts/rime-local.sh"
probe_work="$(mktemp -d)"
trap 'rm -rf "$probe_work"' EXIT
mkdir -p "$probe_work/user"
prepare_rime_data "$ice" "$probe_work/shared"
adapt_rime_data "$probe_work/shared"
compile_rime "$root/backend/rime_t9.c" "$probe_work/rime-t9" "${2:-}"
python3 "$root/prototype/serve.py" "$probe_work/rime-t9" "$probe_work/shared" "$probe_work/user" "${3:-8765}"
