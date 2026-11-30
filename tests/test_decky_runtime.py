from hashlib import sha256
from io import BytesIO
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

from py_modules import decky_runtime as runtime


def make_archive(path, extra=None):
    with tarfile.open(path, "w:gz") as archive:
        if extra is not None:
            archive.addfile(extra)
        for name in runtime._REQUIRED:
            data = name.encode()
            entry = tarfile.TarInfo(f"t9-runtime/{name}")
            entry.size = len(data)
            archive.addfile(entry, BytesIO(data))
    return sha256(path.read_bytes()).hexdigest()


class RuntimeInstall(unittest.TestCase):
    def test_verified_install_and_keep_existing_runtime(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source = root / "runtime.tar.gz"
            target = root / "data" / "t9-runtime"
            digest = make_archive(source)
            self.assertEqual(runtime.install_runtime(str(source), target), "checksum")
            self.assertFalse(target.exists())
            with patch.object(runtime, "ARCHIVE_SHA256", digest):
                self.assertEqual(runtime.install_runtime(str(source), target), "installed")
            self.assertEqual(runtime.runtime_status(target), "installed")
            self.assertEqual((target / "rime-t9").stat().st_mode & 0o777, 0o700)
            self.assertEqual(runtime.install_runtime(str(source), target), "exists")
            self.assertEqual(list(target.parent.iterdir()), [target])

    def test_incomplete_runtime_is_kept_for_recovery(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "t9-runtime"
            target.mkdir()
            (target / "note").write_text("existing")
            self.assertEqual(runtime.install_runtime("ignored", target), "incomplete")
            self.assertEqual((target / "note").read_text(), "existing")

    def test_each_required_file_is_checked_without_replacing_existing_data(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source, target = root / "runtime.tar.gz", root / "t9-runtime"
            with patch.object(runtime, "ARCHIVE_SHA256", make_archive(source)):
                self.assertEqual(runtime.install_runtime(str(source), target), "installed")
                for name in runtime._REQUIRED:
                    with self.subTest(missing=name):
                        path = target / name
                        saved = path.with_suffix(".backup")
                        path.rename(saved)
                        self.assertEqual(runtime.runtime_status(target), "incomplete")
                        self.assertEqual(runtime.install_runtime(str(source), target), "incomplete")
                        self.assertFalse(path.exists())
                        self.assertEqual(saved.read_text(), name)
                        saved.rename(path)
                self.assertEqual(runtime.runtime_status(target), "installed")

    def test_traversal_and_symlinks_fail_even_with_matching_hash(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            target = root / "t9-runtime"
            source = root / "runtime.tar.gz"
            traversal = tarfile.TarInfo("t9-runtime/../outside")
            symlink = tarfile.TarInfo("t9-runtime/link")
            symlink.type = tarfile.SYMTYPE
            symlink.linkname = "/tmp/other"
            for entry in (traversal, symlink):
                with patch.object(runtime, "ARCHIVE_SHA256", make_archive(source, entry)):
                    self.assertEqual(runtime.install_runtime(str(source), target), "invalid")
                self.assertFalse(target.exists())
                self.assertFalse((root / "outside").exists())


if __name__ == "__main__":
    unittest.main()
