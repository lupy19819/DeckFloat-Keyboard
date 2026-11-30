"""Install the known offline runtime from a user-selected local archive."""
import hashlib
import os
from pathlib import Path, PurePosixPath
import platform
import shutil
import stat
import tarfile
import tempfile

ARCHIVE_SHA256 = "5e95b6f45b86bf64b0938bce2c7fa521d1c3fd6f8c030b2b955a6f12059412d3"
_ARCHIVE_LIMIT = 80 * 1024 * 1024
_OUTPUT_LIMIT = 480 * 1024 * 1024
_REQUIRED = ("rime-t9", "shared/t9.schema.yaml", "shared/build/t9.prism.bin",
             "lib/librime.so.1", "lib/librime-lua.so")


def install_platform():
    return platform.system() == "Linux" and platform.machine() == "x86_64"


def runtime_status(runtime):
    if not runtime.exists() and not runtime.is_symlink():
        return "missing"
    if not all((runtime / name).is_file() for name in _REQUIRED):
        return "incomplete"
    if not os.access(runtime / "rime-t9", os.X_OK):
        return "permissions"
    return "installed"


def _snapshot(source, snapshot):
    digest = hashlib.sha256()
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    with os.fdopen(os.open(source, flags), "rb") as reader, snapshot.open("xb") as writer:
        details = os.fstat(reader.fileno())
        if not stat.S_ISREG(details.st_mode) or not 0 < details.st_size <= _ARCHIVE_LIMIT:
            return False
        remaining = _ARCHIVE_LIMIT
        while True:
            chunk = reader.read(1024 * 1024)
            if not chunk:
                return digest.hexdigest() == ARCHIVE_SHA256
            remaining -= len(chunk)
            if remaining < 0:
                return False
            digest.update(chunk)
            writer.write(chunk)


def _unpack(snapshot, output):
    seen = set()
    remaining = _OUTPUT_LIMIT
    with tarfile.open(snapshot, "r:gz") as archive:
        for member in archive:
            path = PurePosixPath(member.name)
            if (path.is_absolute() or not path.parts or path.parts[0] != "t9-runtime" or
                    ".." in path.parts or path in seen or len(seen) >= 1024):
                raise ValueError("archive path")
            seen.add(path)
            target = output.joinpath(*path.parts)
            if member.isdir():
                target.mkdir(mode=0o700, parents=True, exist_ok=True)
                continue
            if not member.isfile() or not 0 <= member.size <= remaining:
                raise ValueError("archive member")
            remaining -= member.size
            target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            with archive.extractfile(member) as source, target.open("xb") as destination:
                shutil.copyfileobj(source, destination, 1024 * 1024)
            target.chmod(0o700 if path == PurePosixPath("t9-runtime/rime-t9") else 0o600)


def install_runtime(path, runtime):
    try:
        present = runtime_status(runtime)
        if present != "missing":
            return "exists" if present == "installed" else present
        if not isinstance(path, str) or not path or len(path) > 4096 or not Path(path).is_absolute():
            return "file"
        runtime.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=".df-install-", dir=runtime.parent) as staging:
            staging = Path(staging)
            snapshot = staging / "runtime.tar.gz"
            try:
                if not _snapshot(path, snapshot):
                    return "checksum"
            except OSError:
                return "file"
            _unpack(snapshot, staging)
            prepared = staging / "t9-runtime"
            if runtime_status(prepared) != "installed":
                return "invalid"
            if runtime_status(runtime) != "missing":
                return "exists"
            prepared.rename(runtime)
        return "installed"
    except (OSError, ValueError, tarfile.TarError):
        return "invalid"
