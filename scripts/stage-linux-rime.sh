#!/usr/bin/env bash
# Build a private runtime on a trusted glibc x86-64 Linux build environment.
# Copy the output directory to the plugin data directory. This script never installs system files.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
source "$repo/scripts/rime-local.sh"
ice="$(cd "${1:?usage: stage-linux-rime.sh RIME_ICE_CHECKOUT DESTINATION_PARENT}" && pwd)"
destination="${2:?destination parent required}"
if [[ "$(uname -s)" != "Linux" || "$(uname -m)" != "x86_64" ]] || ! getconf GNU_LIBC_VERSION >/dev/null; then
  echo "Build on glibc x86-64 Linux." >&2
  exit 2
fi
mkdir -p "$destination"
if [[ -e "$destination/t9-runtime" ]]; then
  echo "Existing t9-runtime directory. Choose an empty staging path." >&2
  exit 2
fi
runtime="$(mktemp -d "$destination/.t9-stage.XXXXXX")"
run_test="$(mktemp -d)"
trap 'rm -rf "$runtime" "$run_test"' EXIT
mkdir "$runtime/lib"
lua="${RIME_LUA_SO:-}"
if [[ -z "$lua" ]]; then
  lua="$(find "$(pkg-config --variable=libdir rime)" -maxdepth 3 \( -name 'librime-lua.so' -o -name 'librime-lua.so.*' \) -print -quit)"
fi
test -f "$lua"

mkdir -m 700 "$run_test/user"
prepare_rime_data "$ice" "$runtime/shared"
adapt_rime_data "$runtime/shared"
compile_rime "$repo/backend/rime_t9.c" "$runtime/rime-t9"
cp -L "$lua" "$runtime/lib/librime-lua.so"
ldd "$runtime/rime-t9" "$runtime/lib/librime-lua.so" > "$run_test/link-map"
if rg -q 'not found' "$run_test/link-map"; then cat "$run_test/link-map" >&2; exit 1; fi
awk '/=> \/.*\.so/ {print $1, $3}' "$run_test/link-map" | sort -u |
  while read -r soname location; do
    case "$soname" in
      libc.so.*|libm.so.*|libdl.so.*|libpthread.so.*|librt.so.*|ld-linux*) continue ;;
    esac
    cp -L "$location" "$runtime/lib/$soname"
  done
{
  getconf GNU_LIBC_VERSION
  pkg-config --modversion rime
  echo "rime-ice 927e1cf1d3eeb9bf4be85e3f684dba4dd485b6f6 (local schema adaptation)"
  file "$runtime/rime-t9"
  readelf --version-info "$runtime/rime-t9" "$runtime/lib/"*.so* | awk '/Name: GLIBC_/ {print $3}' | sort -Vu
} > "$runtime/build-info.txt"
LD_LIBRARY_PATH="$(cd "$runtime/lib" && pwd)" DECKFLOAT_RIME_LUA_LIBRARY="$(cd "$runtime/lib" && pwd)/librime-lua.so" \
  python3 "$repo/tests/rime-protocol.py" "$runtime/rime-t9" "$runtime/shared" "$run_test/user"
if [[ -d "$run_test/user/build" ]]; then
  mkdir -p "$runtime/shared/build"
  cp -R "$run_test/user/build/." "$runtime/shared/build/"
fi
mv "$runtime" "$destination/t9-runtime"
echo "Prepared $destination/t9-runtime"
