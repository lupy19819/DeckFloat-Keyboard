"""User-initiated local export. Accept only the numeric diagnostic format."""
import asyncio
import json
import os
import tempfile
from pathlib import Path
from tempfile import NamedTemporaryFile

try:
    import resource_manager as resources
    from update_credentials import CredentialSession
    from plugin_updates import check, prepare
    from decky_ime import RimeChild, runtime_paths
    from language_packs import CHINESE, resolve_pack
    from decky_runtime import install_platform, install_runtime, runtime_status
except ModuleNotFoundError:
    from py_modules import resource_manager as resources
    from py_modules.update_credentials import CredentialSession
    from py_modules.plugin_updates import check, prepare
    from py_modules.decky_ime import RimeChild, runtime_paths
    from py_modules.language_packs import CHINESE, resolve_pack
    from py_modules.decky_runtime import install_platform, install_runtime, runtime_status

try:
    from linux_pad import LinuxPad
except ModuleNotFoundError:
    from py_modules.linux_pad import LinuxPad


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
        if event == 16 and result == 1 and len(metrics) == 1:
            length = 1
            if not _integer(metrics[0], 0, 1000000):
                return False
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
        self.linux_pad = LinuxPad()
        self._init_other()

    async def pad_start(self, token):
        return self.linux_pad.start(token)

    async def pad_poll(self, token):
        return self.linux_pad.poll(token)

    async def pad_close(self, token):
        if isinstance(token, str):
            self.linux_pad.close(token)
        return {"status":"closed"}

    def _init_other(self):
        self.update_lock = asyncio.Lock()
        self.credential_lock = asyncio.Lock()
        self.credentials = CredentialSession()
        self.resource_task = None
        self.resource_progress = {'phase':'idle','received':0,'total':0}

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

    def _resource_busy(self):
        return self.resource_task is not None and not self.resource_task.done()

    async def resource_info(self, pack_id):
        paths = runtime_paths()
        if resolve_pack(pack_id) != CHINESE or paths is None or not resources.install_platform():
            return {'local':'unavailable','phase':'idle'}
        return {**resources.local(paths[1]), **self.resource_progress, 'busy':self._resource_busy()}

    async def resource_check(self, pack_id):
        if resolve_pack(pack_id) != CHINESE or runtime_paths() is None or not resources.install_platform():
            return {'status':'unavailable'}
        return await asyncio.to_thread(resources.latest)

    async def resource_start(self, pack_id, version, digest):
        paths = runtime_paths()
        if resolve_pack(pack_id) != CHINESE or paths is None or not resources.install_platform():
            return {'status':'unavailable'}
        if type(version) is not int or not isinstance(digest,str) or self.ime.unloaded:
            return {'status':'invalid'}
        if self._resource_busy() or self.update_lock.locked():
            return {'status':'busy'}
        self.resource_progress = {'phase':'checking','received':0,'total':0}
        self.resource_task = asyncio.create_task(self._resource_install(paths[1],version,digest))
        return {'status':'started'}

    async def _resource_install(self, runtime, version, digest):
        try:
            offer = await asyncio.to_thread(resources.latest)
            if offer.get('status') != 'available':
                self.resource_progress['phase'] = offer.get('status','network')
                return
            if offer.get('version') != version or offer.get('sha256') != digest:
                self.resource_progress['phase'] = 'changed'
                return
            if self.ime.unloaded:
                self.resource_progress['phase'] = 'cancelled'
                return
            runtime.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
            self.resource_progress = {'phase':'downloading','received':0,'total':offer['size']}
            def progress(received,total):
                self.resource_progress = {'phase':'downloading','received':received,'total':total}
            with tempfile.TemporaryDirectory(prefix='.df-resource-download-',dir=runtime.parent) as directory:
                source = Path(directory) / 'resource.tar.gz'
                result = await asyncio.to_thread(resources.download,offer,source,progress)
                if result != 'ready':
                    self.resource_progress['phase'] = result
                    return
                async with self.ime.lock:
                    if self.ime.unloaded or self.ime.token is not None:
                        self.resource_progress['phase'] = 'active'
                        return
                    await self.ime._stop()
                    self.resource_progress['phase'] = 'installing'
                    self.resource_progress['phase'] = await asyncio.to_thread(resources.install_archive,source,runtime,offer)
        except Exception:
            self.resource_progress['phase'] = 'invalid'

    async def resource_remove(self, pack_id):
        paths = runtime_paths()
        if resolve_pack(pack_id) != CHINESE or paths is None or self.ime.unloaded:
            return {'status':'unavailable'}
        if self._resource_busy():
            return {'status':'busy'}
        async with self.ime.lock:
            if self._resource_busy() or self.ime.token is not None:
                return {'status':'active'}
            await self.ime._stop()
            result = await asyncio.to_thread(resources.remove,paths[1])
            self.resource_progress = {'phase':result,'received':0,'total':0}
            return {'status':result}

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
            if self.ime.unloaded or self._resource_busy():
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
        self.linux_pad.close()
        await self.ime.shutdown()
        if self.resource_task is not None:
            await asyncio.shield(self.resource_task)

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
