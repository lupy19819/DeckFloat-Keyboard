"""One on-demand Rime child owned by the current Decky keyboard session."""
import asyncio
import json
import os
from pathlib import Path
import platform
import re
import secrets
from collections import deque

if __package__:
    from .decky_runtime import runtime_status
    from .language_packs import CHINESE, resolve_pack
    from .spell_bridge import SPELL, clean_preedit, prepare, spell_commands
else:
    from decky_runtime import runtime_status
    from language_packs import CHINESE, resolve_pack
    from spell_bridge import SPELL, clean_preedit, prepare, spell_commands

COMMAND = re.compile(r"[1-9]|state|clear|back|space|prev|next|select (?:[0-9]|[12][0-9]|3[01])")


def runtime_paths():
    location = os.environ.get("DECKY_PLUGIN_RUNTIME_DIR", "")
    if not location or not Path(location).is_absolute() or os.geteuid() == 0:
        return None
    data = Path(location)
    return data, data / CHINESE.runtime_dir


class RimeChild:
    IDLE_SECONDS = 30

    def __init__(self):
        self._lock = None
        self.child = None
        self.token = None
        self.owner = None
        self.opening = {}
        self.cancelled = deque(maxlen=128)
        self.unloaded = False
        self.context = {}
        self.spell_history = []
        self.idle_task = None
        self.engine_key = None

    @property
    def lock(self):
        if self._lock is None:
            self._lock = asyncio.Lock()
        return self._lock

    async def _request(self, command, timeout):
        self.child.stdin.write((command + "\n").encode("ascii"))
        # The bounded protocol keeps only one short command in flight.
        await self.child.stdin.drain()
        line = await asyncio.wait_for(self.child.stdout.readline(), timeout=timeout)
        return json.loads(line)

    def _cancel_idle(self):
        task, self.idle_task = self.idle_task, None
        if task is not None and task is not asyncio.current_task():
            task.cancel()

    async def _expire_idle(self, child):
        try:
            await asyncio.sleep(self.IDLE_SECONDS)
            async with self.lock:
                if self.child is child and self.token is None and self.idle_task is asyncio.current_task():
                    await self._stop()
        except asyncio.CancelledError:
            pass

    async def purge_idle(self):
        async with self.lock:
            if self.token is None:
                return {"status": "closed", "stopped": await self._stop()}
            return {"status": "active", "stopped": False}

    async def _stop(self):
        self._cancel_idle()
        self.engine_key = None
        child = self.child
        self.child = self.token = self.owner = None
        self.context = {}
        self.spell_history = []
        if child is None:
            return False
        if child.returncode is not None:
            return True
        child.stdin.close()

        reaper = asyncio.create_task(self._reap(child))
        try:
            await asyncio.shield(reaper)
        except asyncio.CancelledError:
            await reaper
            raise
        return True

    @staticmethod
    async def _reap(child):
        try:
            await asyncio.wait_for(child.wait(), timeout=1)
        except asyncio.TimeoutError:
            try:
                child.kill()
            except ProcessLookupError:
                pass
            await child.wait()

    async def open(self, learning, owner=None, pack_id=CHINESE.id):
        if resolve_pack(pack_id) != CHINESE:
            return {"status": "unavailable"}
        if owner is not None and (not isinstance(owner, str) or not re.fullmatch(r"[0-9a-f]{32}", owner)):
            return {"status": "unavailable"}
        if self.unloaded or (owner is not None and owner in self.cancelled):
            return {"status": "cancelled"}
        if owner is not None and owner in self.opening:
            return {"status": "stale"}
        if owner is not None:
            self.opening[owner] = asyncio.current_task()
        try:
            return await self._open(learning, owner)
        except asyncio.CancelledError:
            if self.unloaded or owner in self.cancelled:
                return {"status": "cancelled"}
            raise
        finally:
            self.opening.pop(owner, None)

    async def _open(self, learning, owner):
        paths = runtime_paths()
        if paths is None or type(learning) is not bool:
            return {"status": "unavailable"}
        base, runtime = paths
        binary = runtime / "rime-t9"
        shared = runtime / "shared"
        if platform.system() != "Linux" or platform.machine() not in {"x86_64", "aarch64"}:
            return {"status": "platform"}
        status = runtime_status(runtime)
        if status != "installed":
            return {"status": status}

        async with self.lock:
            try:
                if self.unloaded or (owner is not None and owner in self.cancelled):
                    return {"status": "cancelled"}
                status = runtime_status(runtime)
                if status != "installed":
                    return {"status": status}
                engine_key = (runtime, learning, CHINESE.id)
                if (self.child is not None and self.child.returncode is None and self.token is None
                        and self.engine_key == engine_key and self.idle_task is not None):
                    self._cancel_idle()
                    try:
                        self.context = await self._request("state", 1)
                        if (self.context.get("preedit") or self.context.get("commit") or
                                self.context.get("candidates")):
                            raise ValueError("uncleared session")
                    except (OSError, ValueError, asyncio.TimeoutError):
                        await self._stop()
                    else:
                        self.token = secrets.token_hex(16)
                        self.owner = owner
                        return {"status": "ready", "token": self.token, "reused": True}
                await self._stop()
                state = base / (CHINESE.learning_dir if learning else CHINESE.private_dir)
                state.mkdir(mode=0o700, parents=True, exist_ok=True)
                prepare(state, learning)
                env = {**os.environ, "LD_LIBRARY_PATH": str(runtime / "lib"), "DECKFLOAT_RIME_QUIET": "1"}
                lua = runtime / "lib" / "librime-lua.so"
                if lua.is_file():
                    env["DECKFLOAT_RIME_LUA_LIBRARY"] = str(lua)
                else:
                    env.pop("DECKFLOAT_RIME_LUA_LIBRARY", None)
                launch = asyncio.create_task(asyncio.create_subprocess_exec(
                    str(binary), str(shared), str(state),
                    stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.DEVNULL, env=env,
                ))
                try:
                    self.child = await asyncio.shield(launch)
                except asyncio.CancelledError:
                    try:
                        self.child = await launch
                    except OSError:
                        pass
                    raise
                self.context = await self._request("state", 45)
                self.engine_key = engine_key
                self.token = secrets.token_hex(16)
                self.owner = owner
                return {"status": "ready", "token": self.token}
            except asyncio.CancelledError:
                stopped = await self._stop()
                if self.unloaded or owner in self.cancelled:
                    return {"status": "cancelled", "stopped": stopped}
                raise
            except (OSError, ValueError, asyncio.TimeoutError):
                return {"status": "failed", "stopped": await self._stop()}

    async def action(self, token, command):
        if not isinstance(command, str) or not (COMMAND.fullmatch(command) or SPELL.fullmatch(command) or command == "unspell"):
            return {"status": "command"}
        async with self.lock:
            if not token or token != self.token or self.child is None:
                return {"status": "stale"}
            try:
                spelling = SPELL.fullmatch(command)
                if spelling:
                    old = clean_preedit(self.context.get("preedit"))
                    if not old:
                        return {"status": "ready", "context": {**self.context, "ok": False, "commit": ""}}
                    result = await self._spell(spelling.group(1))
                    if not result.get("preedit") or not result.get("candidates"):
                        result = await self._spell(old)
                        result["ok"] = False
                    else:
                        self.spell_history.append(old)
                        self.spell_history = self.spell_history[-32:]
                    self.context = result
                elif command == "unspell":
                    if not self.spell_history:
                        return {"status": "ready", "context": {**self.context, "ok": False, "commit": "", "canUndoSpell": False}}
                    self.context = await self._spell(self.spell_history.pop())
                elif command == "prev" and not self.context.get("preedit"):
                    # The empty-composition Page_Up is reserved for the internal bridge.
                    self.context = {**self.context, "ok": False, "commit": ""}
                else:
                    self.context = await self._request(command, 3)
                    if command not in ("state", "prev", "next"):
                        self.spell_history = []
                if self.spell_history:
                    self.context["canUndoSpell"] = True
                else:
                    self.context.pop("canUndoSpell", None)
                return {"status": "ready", "context": self.context}
            except asyncio.CancelledError:
                await self._stop()
                raise
            except (OSError, ValueError, asyncio.TimeoutError):
                return {"status": "failed", "stopped": await self._stop()}

    async def _spell(self, value):
        commands = spell_commands(value)
        self.child.stdin.write(("\n".join(commands) + "\n").encode("ascii"))
        await self.child.stdin.drain()
        async def read_all():
            result = {}
            for _ in commands:
                result = json.loads(await self.child.stdout.readline())
                if result.get("commit"):
                    raise ValueError("unexpected spelling commit")
            return result
        return await asyncio.wait_for(read_all(), timeout=3)

    async def close(self, token, keep_warm=False):
        async with self.lock:
            if token is None or token == self.token:
                if (keep_warm is True and token is not None and not self.unloaded and
                        self.child is not None and self.child.returncode is None):
                    # Revoke the token before any await; only a proven empty engine may be reused.
                    self.token = self.owner = None
                    self.spell_history = []
                    try:
                        self.context = await self._request("clear", 1)
                        if (self.context.get("preedit") or self.context.get("commit") or
                                self.context.get("candidates")):
                            raise ValueError("uncleared session")
                        self.idle_task = asyncio.create_task(self._expire_idle(self.child))
                        return {"status": "closed", "stopped": False, "warm": True}
                    except asyncio.CancelledError:
                        await self._stop()
                        raise
                    except (OSError, ValueError, asyncio.TimeoutError):
                        pass
                return {"status": "closed", "stopped": await self._stop()}
        return {"status": "closed", "stopped": False}

    async def cancel(self, owner):
        if not isinstance(owner, str) or not re.fullmatch(r"[0-9a-f]{32}", owner):
            return {"status": "stale"}
        if owner in self.cancelled:
            return {"status": "cancelled"}
        self.cancelled.append(owner)
        opening = self.opening.get(owner)
        if opening and not opening.done():
            opening.cancel()
        if owner == self.owner:
            async with self.lock:
                if owner == self.owner:
                    return {"status": "cancelled", "stopped": await self._stop()}
        return {"status": "cancelled"}

    async def shutdown(self):
        self.unloaded = True
        pending = tuple(self.opening.items())
        opening = tuple(task for _, task in pending)
        for owner, task in pending:
            if owner not in self.cancelled and not task.done():
                task.cancel()
        if opening:
            await asyncio.gather(*opening, return_exceptions=True)
        await self.close(None)
