"""Smoke the real helper through Decky's backend methods, as a non-root Linux user."""
import asyncio
import os

from main import Plugin


async def main():
    assert os.geteuid() != 0
    plugin = Plugin()
    result = await plugin.ime_open(False)
    assert result["status"] == "ready", result
    token = result["token"]
    try:
        for digit in "6442662":
            state = await plugin.ime_action(token, digit)
            assert state["status"] == "ready" and state["context"]["ok"]
        index = state["context"]["candidates"].index("你好吗")
        selected = await plugin.ime_action(token, f"select {index}")
        assert selected["context"]["commit"] == "你好吗"
        assert await plugin.ime_action(token, "unsupported input") == {"status": "command"}
    finally:
        await plugin._unload()
    assert await plugin.ime_action(token, "state") == {"status": "stale"}
    print("PASS real Decky backend RPC methods / Unicode / cleanup")


asyncio.run(main())
