import asyncio
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from main import Plugin


class TestExport(unittest.TestCase):
    def test_atomic_local_export_and_numeric_allowlist(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {"DECKY_PLUGIN_RUNTIME_DIR": directory}):
            path = Path(directory) / "diagnostics.json"
            payload = {"schema": 1, "steamBuild": 1794536281, "dropped": 0, "rows": [
                [1, 1, 4, 0], [2, 1, 6, 0, 1, 600, 1000, 200, 1280, 800, 100],
                [3, 1, 10, 2], [4, 1, 18, 19, 2, 0], [5, 1, 19, 2, 20, 0, 0],
                [6, 1, 20, 1, 450], [7, 1, 21, 1], [8, 1, 22, 11], [9, 1, 23, 1], [10, 1, 24, 1], [11, 1, 16, 1, 2], [12, 1, 16, 2]]}
            export = Plugin().export_diagnostics
            with patch("main.os.geteuid", return_value=0):
                self.assertEqual(asyncio.run(export(payload))["status"], "permission")
                self.assertFalse(path.exists())
            with patch("main.os.geteuid", return_value=1000):
                self.assertEqual(asyncio.run(export(payload))["status"], "saved")
                self.assertEqual(json.loads(path.read_text()), payload)
                self.assertEqual(path.stat().st_mode & 0o777, 0o600)
                for bad in (
                    {**payload, "text": "test password"},
                    {**payload, "rows": [[3, 1, 10, 2, "text"]]},
                    {**payload, "rows": [[3, True, 10, 2]]},
                    {**payload, "rows": [[6, 1, 20, 1, -1]]},
                    {**payload, "rows": [[6, 1, 20, 11, 10]]},
                    {**payload, "rows": [[7, 1, 21, 0]]},
                    {**payload, "rows": [[8, 1, 22, 15]]},
                    {**payload, "rows": [[9, 1, 23, 1, "输入内容"]]},
                    {**payload, "rows": [[11, 1, 16, 1, -1]]},
                    {**payload, "rows": [[11, 1, 16, 2, 3]]},
                    {**payload, "rows": payload["rows"] * 513},
                ):
                    self.assertEqual(asyncio.run(export(bad))["status"], "schema")
                self.assertEqual(json.loads(path.read_text()), payload)
                self.assertEqual(list(Path(directory).iterdir()), [path])


if __name__ == "__main__":
    unittest.main()
