"""Build separate reproducible Decky install and developer source archives."""
from hashlib import sha256
import json
from pathlib import Path, PurePosixPath
from stat import S_IFREG
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = "DeckFloat Keyboard M0"
META = json.loads((ROOT / "package.json").read_text())
VERSION = f"v{META['version']}"
COMMON = (
    "plugin.json", "package.json", "pnpm-lock.yaml", "rollup.config.js", "tsconfig.json",
    "LICENSE", "THIRD_PARTY_NOTICES.md", "README.md", "CHANGELOG.md",
    "DeckFloat_Keyboard_Development_Plan.md", "main.py",
)
API = ROOT / "node_modules/@decky/api"
if not API.exists():
    API = ROOT / "third-party/decky-api"
output = ROOT / "artifacts" / VERSION


def sources(folder, suffixes):
    return {path.relative_to(ROOT).as_posix(): path for path in (ROOT / folder).rglob("*")
            if path.is_file() and path.suffix in suffixes}


def mode(name):
    executable = name in {"scripts/run-rime-probe.sh", "scripts/run-t9-prototype.sh", "scripts/stage-linux-rime.sh"}
    return S_IFREG | (0o755 if executable else 0o644)


def archive_files(prefix, bundle):
    assert all(path.is_file() and not path.is_symlink() for path in bundle.values())
    target = output / (prefix + ".zip")
    with NamedTemporaryFile(dir=output, delete=False) as tmp:
        temporary = Path(tmp.name)
    try:
        with ZipFile(temporary, "w") as archive:
            for name, path in sorted(bundle.items()):
                entry = ZipInfo(f"{prefix}/{name}", date_time=(2026, 11, 29, 0, 0, 0))
                entry.create_system = 3
                entry.external_attr = mode(name) << 16
                archive.writestr(entry, path.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
        with ZipFile(temporary) as archive:
            assert archive.testzip() is None
            entries = archive.infolist()
            assert len(entries) == len(bundle)
            for entry in entries:
                path = PurePosixPath(entry.filename)
                assert path.parts[0] == prefix and ".." not in path.parts
                name = PurePosixPath(*path.parts[1:]).as_posix()
                assert entry.external_attr >> 16 == mode(name)
                assert archive.read(entry) == bundle[name].read_bytes()
        temporary.chmod(0o644)
        temporary.replace(target)
    finally:
        temporary.unlink(missing_ok=True)
    digest = sha256(target.read_bytes()).hexdigest()
    target.with_suffix(".sha256").write_text(f"{digest}  {target.name}\n")
    print(f"PASS {target.name}: {len(bundle)} files, SHA-256 {digest}")


def main():
    base = {name: ROOT / name for name in COMMON}
    base.update(sources("py_modules", {".py"}))
    base.update(sources("src", {".tsx", ".ts"}))
    base.update(sources("docs", {".md"}))
    install = {**base, **{name: ROOT / name for name in ("dist/index.js", "dist/index.js.map")}}
    for name in ("LICENSE", "package.json", "src/index.ts", "src/types.ts", "src/types.d.ts"):
        install[f"third-party/decky-api/{name}"] = API / name
    dev = {**base, ".gitignore": ROOT / ".gitignore",
           ".github/workflows/release.yml": ROOT / ".github/workflows/release.yml"}
    for folder, suffixes in (
        ("backend", {".c", ".h"}), ("prototype", {".html", ".css", ".mjs", ".py"}),
        ("scripts", {".py", ".sh", ".mjs", ".js"}), ("tests", {".mjs", ".ts", ".py"}),
    ):
        dev.update(sources(folder, suffixes))

    for name in ("LICENSE", "package.json", "src/index.ts", "src/types.ts", "src/types.d.ts"):
        dev[f"third-party/decky-api/{name}"] = API / name
    for path in (ROOT / "third-party/rime-ice-syllables").glob("*"):
        if path.is_file():
            install[path.relative_to(ROOT).as_posix()] = path
            dev[path.relative_to(ROOT).as_posix()] = path
    metadata = json.loads(install["plugin.json"].read_text())
    assert metadata["name"] == PLUGIN and metadata["api_version"] == 1 and metadata["flags"] == []
    assert f'export const currentVersion = "{META["version"]}";' in (ROOT / "src/product/version.ts").read_text()
    assert "remote_binary" not in META
    assert "export { index as default };" in install["dist/index.js"].read_text()
    assert "tests/t9-browser.mjs" in dev and "prototype/mock.html" in dev and "backend/rime_probe.c" in dev
    assert not set(install) & {"prototype/serve.py", "backend/rime_t9.c", "tests/browser.mjs"}
    output.mkdir(parents=True, exist_ok=True)
    archive_files(PLUGIN, install)
    archive_files(f"DeckFloat Keyboard {VERSION} Source", dev)


if __name__ == "__main__":
    main()
