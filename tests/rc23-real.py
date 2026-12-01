"""Verify larger candidate menus with the exact shipped engine, not a fixture."""
import asyncio
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from py_modules.decky_ime import RimeChild

async def main():
    runtime=Path(sys.argv[1]).resolve()
    with tempfile.TemporaryDirectory() as data, patch("py_modules.decky_ime.runtime_paths",return_value=(Path(data),runtime)):
        service=RimeChild()
        try:
            opened=await service.open(False,"a"*32)
            assert opened["status"]=="ready",opened
            token=opened["token"]
            async def act(command):
                result=await service.action(token,command)
                assert result["status"]=="ready",result
                return result["context"]
            # One numeric key has many valid syllables. The last candidate
            # must be selectable through the existing current-page index API.
            # Find a sufficiently ambiguous fixture; a single digit may
            # legitimately return only a few total candidates.
            first=None
            for digits in ("64","44","74","94664","64426","636"):
                await act("clear")
                for digit in digits:
                    candidate=await act(digit)
                print("candidate probe",digits,len(candidate["candidates"]),candidate["lastPage"],flush=True)
                if len(candidate["candidates"])==16 and not candidate["lastPage"]:
                    first=candidate
                    break
            assert first is not None and first["page"]==0, candidate
            second=await act("next")
            assert second["page"]==1 and second["candidates"]!=first["candidates"] and not second["commit"],second
            previous=await act("prev")
            assert previous["page"]==0 and previous["candidates"]==first["candidates"],previous
            committed=await act("select 15")
            assert committed["commit"]==first["candidates"][15],(first,committed)
            await act("clear")
            await act("6")
            state=await act("4")
            assert state["preedit"] and state["candidates"],state
            locked=await act("spell ni")
            assert locked["preedit"] and locked["candidates"] and locked.get("canUndoSpell"),locked
            restored=await act("unspell")
            assert restored["candidates"]==state["candidates"],(state,restored)
            print("PASS RC23 shipped Rime runtime: page_size=16, forward/back paging, select 15, spelling and undo")
        finally:
            await service.shutdown()
asyncio.run(main())
