"""Trusted, versioned pack descriptors; new engines require explicit registration."""
from dataclasses import dataclass

@dataclass(frozen=True)
class LanguagePack:
    id: str
    api_version: int
    locale: str
    engine: str
    runtime_dir: str | None
    private_dir: str | None = None
    learning_dir: str | None = None

NATIVE = LanguagePack("steam-native", 1, "und", "steam", None)
CHINESE = LanguagePack("zh-Hans-t9", 1, "zh-Hans", "rime-t9", "t9-runtime", "t9-private-rc2", "t9-learning-rc2")
PACKS = {p.id: p for p in (NATIVE, CHINESE)}

def resolve_pack(pack_id):
    return PACKS.get(pack_id) if isinstance(pack_id, str) else None
