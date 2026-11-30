# Shared by the M0 regression and prototype. Sourced only by workspace scripts.
prepare_rime_data() {
  local expected=927e1cf1d3eeb9bf4be85e3f684dba4dd485b6f6
  if ! git -C "$1" cat-file -e "$expected^{commit}"; then
    echo "Missing pinned rime-ice commit $expected" >&2
    return 2
  fi
  mkdir -p "$2"
  git -C "$1" archive "$expected" | tar -x -C "$2"
}

adapt_rime_data() {
  python3 - "$1/t9.schema.yaml" <<'PY'
import pathlib, sys
schema = pathlib.Path(sys.argv[1])
source = schema.read_text()
assert source.count("    - t9_processor\n") == 1
schema.write_text(source.replace("    - t9_processor\n", ""))
PY
}

compile_rime() {
  local source="$1" output="$2" prefix="${3:-}"
  if [[ -n "$prefix" ]]; then
    "${CC:-cc}" -Wall -Wextra -Werror -O2 -I"$prefix/include" -L"$prefix/lib" -Wl,-rpath,"$prefix/lib" \
      "$source" -lrime -o "$output"
  else
    # shellcheck disable=SC2046
    "${CC:-cc}" -Wall -Wextra -Werror -O2 $(pkg-config --cflags rime) \
      "$source" $(pkg-config --libs rime) -o "$output"
  fi
}
