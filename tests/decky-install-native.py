"""Validate installation of the published runtime through the real backend."""
import asyncio
from pathlib import Path
import sys

from main import Plugin


async def main():
    plugin = Plugin()
    before = await plugin.runtime_info()
    assert before["status"] == "missing", before
    assert await plugin.runtime_install(sys.argv[1]) == {"status": "installed"}
    installed = await plugin.runtime_info()
    assert installed["status"] == "installed"
    assert await plugin.runtime_install(sys.argv[1]) == {"status": "exists"}
    prism = Path(installed["directory"]) / "shared/build/t9.prism.bin"
    backup = prism.with_suffix(".backup")
    prism.rename(backup)
    try:
        assert (await plugin.runtime_info())["status"] == "incomplete"
        assert await plugin.runtime_install(sys.argv[1]) == {"status": "incomplete"}
        assert await plugin.ime_open(False) == {"status": "incomplete"}
        assert backup.is_file() and not prism.exists()
    finally:
        backup.rename(prism)
    owner = "e" * 32
    opened = await plugin.ime_open(False, owner)
    assert opened["status"] == "ready", opened
    token = opened["token"]
    assert (await plugin.ime_action(token, "state"))["status"] == "ready"
    assert await plugin.ime_cancel(owner) == {"status": "cancelled", "stopped": True}
    assert await plugin.ime_action(token, "state") == {"status": "stale"}
    await plugin._unload()
    print("PASS verified local runtime install / intact and incomplete runtimes retained / Rime startup and cancellation")


asyncio.run(main())
