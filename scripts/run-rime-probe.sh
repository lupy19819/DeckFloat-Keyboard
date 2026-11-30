#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
ice="$(cd "${1:?usage: scripts/run-rime-probe.sh RIME_ICE_CHECKOUT [LIBRIME_PREFIX]}" && pwd)"
source "$root/scripts/rime-local.sh"
probe_work="$(mktemp -d)"
trap 'rm -rf "$probe_work"' EXIT
mkdir -p "$probe_work"/{stock,adapted,user-stock,user-adapted}
prepare_rime_data "$ice" "$probe_work/stock"
cp -R "$probe_work/stock/." "$probe_work/adapted"
adapt_rime_data "$probe_work/adapted"
compile_rime "$root/backend/rime_probe.c" "$probe_work/rime-probe" "${2:-}"
stock=0
adapted=0
for profile in stock adapted; do
  echo "=== $profile ==="
  code=0
  "$probe_work/rime-probe" "$probe_work/$profile" "$probe_work/user-$profile" || code=$?
  echo "status=$code"
  find "$probe_work/user-$profile" -name '*.ERROR*' -type f -exec \
    awk '/t9_processor|not registered|failed|Failed|Error/ && ++n <= 10' {} \;
  if [[ "$profile" == stock ]]; then stock="$code"; else adapted="$code"; fi
done
echo "stock=$stock adapted=$adapted"
if [[ "$adapted" != 0 ]]; then exit "$adapted"; fi
mkdir "$probe_work/user-protocol"
compile_rime "$root/backend/rime_t9.c" "$probe_work/rime-t9" "${2:-}"
python3 "$root/tests/rime-protocol.py" "$probe_work/rime-t9" "$probe_work/adapted" "$probe_work/user-protocol"
python3 "$root/tests/rime-quality.py" "$probe_work/rime-t9" "$probe_work/adapted" "$probe_work/quality"
