import asyncio
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from py_modules.decky_ime import RimeChild
from py_modules.decky_runtime import _REQUIRED


def stage_helper(runtime, contents):
    for name in _REQUIRED:
        path = runtime / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.touch()
    binary = runtime / "rime-t9"
    binary.write_text(contents)
    binary.chmod(0o700)


class TestRimeChild(unittest.IsolatedAsyncioTestCase):
    async def test_guard_and_tokens(self):
        service = RimeChild()
        with tempfile.TemporaryDirectory() as folder:
            base = Path(folder)
            runtime = base / "t9-runtime"
            with patch("py_modules.decky_ime.runtime_paths", return_value=(base, runtime)), patch(
                "py_modules.decky_ime.platform.system", return_value="Linux"
            ), patch("py_modules.decky_ime.platform.machine", return_value="x86_64"):
                self.assertEqual(await service.open(False), {"status": "missing"})
                stage_helper(runtime, "#!/bin/sh\nwhile IFS= read -r line; do printf '{\"ok\":true}\\n'; done\n")
                prism = runtime / "shared/build/t9.prism.bin"
                prism.unlink()
                self.assertEqual(await service.open(False), {"status": "incomplete"})
                self.assertIsNone(service.child)
                prism.touch()
                first = await service.open(False)
                self.assertEqual(first["status"], "ready")
                self.assertIn("enable_user_dict: false", (base / "t9-private-rc2" / "t9.custom.yaml").read_text())
                self.assertIn("menu/page_size: 16", (base / "t9-private-rc2" / "t9.custom.yaml").read_text())
                second = await service.open(True)
                self.assertEqual(second["status"], "ready")
                self.assertTrue((base / "t9-learning-rc2" / "t9.custom.yaml").exists())
                self.assertNotEqual(first["token"], second["token"])
                await service.close(first["token"])
                self.assertEqual(await service.action(first["token"], "6"), {"status": "stale"})
                self.assertEqual(await service.action(second["token"], "invalid content"), {"status": "command"})
                self.assertEqual((await service.action(second["token"], "6"))["context"], {"ok": True})
                self.assertEqual(await service.close(second["token"]), {"status": "closed", "stopped": True})
                self.assertIsNone(service.child)

    async def test_cancel_before_open_and_after_unload(self):
        service = RimeChild()
        owner = "a" * 32
        self.assertEqual(await service.cancel(owner), {"status": "cancelled"})
        self.assertEqual(await service.open(False, owner), {"status": "cancelled"})
        await service.shutdown()
        self.assertEqual(await service.open(False, "b" * 32), {"status": "cancelled"})

    async def test_cancelled_initialization_releases_child(self):
        service = RimeChild()
        with tempfile.TemporaryDirectory() as folder:
            base = Path(folder)
            runtime = base / "t9-runtime"
            stage_helper(runtime, "#!/bin/sh\nwhile IFS= read -r line; do :; done\n")
            with patch("py_modules.decky_ime.runtime_paths", return_value=(base, runtime)), patch(
                "py_modules.decky_ime.platform.system", return_value="Linux"
            ), patch("py_modules.decky_ime.platform.machine", return_value="x86_64"):
                owner = "c" * 32
                task = asyncio.create_task(service.open(False, owner))
                while service.child is None:
                    await asyncio.sleep(0.001)
                self.assertEqual(await service.cancel(owner), {"status": "cancelled"})
                self.assertEqual(await asyncio.wait_for(task, timeout=3), {"status": "cancelled", "stopped": True})
                self.assertIsNone(service.child)


if __name__ == "__main__":
    unittest.main()
