"""User-initiated local export. Accept only the numeric diagnostic format."""
import asyncio
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

try:
    from update_credentials import CredentialSession
    from plugin_updates import check, prepare
    from decky_ime import RimeChild, runtime_paths
    from language_packs import CHINESE, resolve_pack
    from decky_runtime import install_platform, install_runtime, runtime_status
except ModuleNotFoundError:
    from py_modules.update_credentials import CredentialSession
    from py_modules.plugin_updates import check, prepare
    from py_modules.decky_ime import RimeChild, runtime_paths
    from py_modules.language_packs import CHINESE, resolve_pack
    from py_modules.decky_runtime import install_platform, install_runtime, runtime_status


def _integer(value, low, high):
    return type(value) is int and low <= value <= high


def _valid(payload):
    if type(payload) is not dict or set(payload) != {"schema", "steamBuild", "dropped", "rows"}:
        return False
    if type(payload["schema"]) is not int or payload["schema"] != 1:
        return False
    build = payload["steamBuild"]
    if build is not None and not _integer(build, 1, 2**53 - 1):
        return False
    rows = payload["rows"]
    if not _integer(payload["dropped"], 0, 2**53 - 1) or type(rows) is not list or len(rows) > 512:
        return False
    for row in rows:
        if type(row) is not list or len(row) < 4:
            return False
        time, session, event, result, *metrics = row
        if not all((_integer(time, 0, 2**31 - 1), _integer(session, 0, 2**53 - 1),
                    _integer(event, 1, 24), _integer(result, 0, 32))):
            return False
        length = {6: 7, 7: 7, 14: 7, 15: 7, 18: 2, 19: 3, 20: 1}.get(event, 0)
        if len(metrics) != length or any(not _integer(value, -1000000, 1000000) for value in metrics):
            return False
        if event == 18 and not (result <= 28 and metrics[0] in (1, 2) and metrics[1] in (0, 1)):
            return False
        if event == 19 and not (result in (1, 2) and 0 <= metrics[1] + metrics[2] <= metrics[0] and
                                metrics[1] >= 0 and metrics[2] >= 0):
            return False
        if event == 20 and not (1 <= result <= 10 and metrics[0] >= 0):
            return False
        status_limits = {21: 4, 22: 14, 23: 5, 24: 2}
        if event in status_limits and not 1 <= result <= status_limits[event]:
            return False
    return True


class Plugin:
    def __init__(self):
        self.ime = RimeChild()
        self.update_lock = asyncio.Lock()
        self.credential_lock = asyncio.Lock()
        self.credentials = CredentialSession()

    async def credential_begin(self):
        async with self.credential_lock:
            return await asyncio.to_thread(self.credentials.begin)

    async def credential_save(self, challenge, encrypted):
        async with self.credential_lock:
            return await asyncio.to_thread(self.credentials.save, challenge, encrypted)

    async def credential_remove(self):
        async with self.credential_lock:
            return await asyncio.to_thread(self.credentials.clear)

    async def update_check(self):
        return await asyncio.to_thread(check)

    async def update_prepare(self, version, digest):
        if self.update_lock.locked():
            return {"status": "busy"}
        async with self.update_lock:
            worker = asyncio.create_task(asyncio.to_thread(prepare, version, digest))
            try:
                return await asyncio.shield(worker)
            except asyncio.CancelledError:
                await worker
                raise

    async def ime_open(self, learning, owner=None, pack_id=CHINESE.id):
        return await self.ime.open(learning, owner, pack_id)

    async def ime_purge_idle(self):
        return await self.ime.purge_idle()

    async def ime_cancel(self, owner):
        return await self.ime.cancel(owner)

    async def runtime_info(self, pack_id=CHINESE.id):
        if resolve_pack(pack_id) != CHINESE:
            return {"status": "unavailable", "directory": ""}
        paths = runtime_paths()
        if paths is None:
            return {"status": "unavailable", "directory": ""}
        _, runtime = paths
        return {"status": runtime_status(runtime), "directory": str(runtime),
                "start": os.environ.get("DECKY_USER_HOME", str(Path.home())) if install_platform() else ""}

    async def runtime_install(self, path, pack_id=CHINESE.id):
        if resolve_pack(pack_id) != CHINESE:
            return {"status": "unavailable"}
        paths = runtime_paths()
        if paths is None or not install_platform():
            return {"status": "unavailable"}
        async with self.ime.lock:
            if self.ime.unloaded:
                return {"status": "unavailable"}
            worker = asyncio.create_task(asyncio.to_thread(install_runtime, path, paths[1]))
            try:
                return {"status": await asyncio.shield(worker)}
            except asyncio.CancelledError:
                await worker
                raise

    async def ime_action(self, token, command):
        return await self.ime.action(token, command)

    async def ime_close(self, token, keep_warm=False):
        if not isinstance(token, str) or not token:
            return {"status": "stale"}
        return await self.ime.close(token, keep_warm)

    async def _unload(self):
        await self.ime.shutdown()

    async def export_diagnostics(self, payload):
        if os.geteuid() == 0:
            return {"status": "permission"}
        if not _valid(payload):
            return {"status": "schema"}
        configured = os.environ.get("DECKY_PLUGIN_RUNTIME_DIR")
        if not configured or not Path(configured).is_absolute():
            return {"status": "directory"}
        directory = Path(configured)
        destination = directory / "diagnostics.json"
        temporary = None
        try:
            directory.mkdir(mode=0o700, parents=True, exist_ok=True)
            with NamedTemporaryFile("w", encoding="utf-8", dir=directory, delete=False) as stream:
                temporary = Path(stream.name)
                json.dump(payload, stream, separators=(",", ":"))
                stream.write("\n")
            temporary.replace(destination)
        except OSError:
            return {"status": "write"}
        finally:
            if temporary is not None:
                try:
                    temporary.unlink(missing_ok=True)
                except OSError:
                    pass
        return {"status": "saved"}
