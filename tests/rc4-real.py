import asyncio, sys, tempfile, time
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from py_modules.decky_ime import RimeChild
async def main():
    runtime=Path(sys.argv[1]).resolve()
    with tempfile.TemporaryDirectory() as directory, patch('py_modules.decky_ime.runtime_paths', return_value=(Path(directory),runtime)):
        service=RimeChild(); service.IDLE_SECONDS=.3
        try:
            start=time.monotonic(); first=await service.open(False,'a'*32,'zh-Hans-t9'); cold=(time.monotonic()-start)*1000
            assert first['status']=='ready',first
            for cmd in ('4','4','spell ge4'):
                result=await service.action(first['token'],cmd); assert result['status']=='ready',result
            assert result['context']['preedit'] and '哥哥' in result['context']['candidates'],result
            pid=service.child.pid
            result=await service.close(first['token'],True);assert result.get('warm'),result
            start=time.monotonic(); second=await service.open(False,'b'*32,'zh-Hans-t9'); warm=(time.monotonic()-start)*1000
            assert second.get('reused') and service.child.pid==pid,second
            assert second['token']!=first['token']
            assert (await service.action(first['token'],'4'))['status']=='stale'
            state=(await service.action(second['token'],'state'))['context'];assert not(state['preedit'] or state['commit'] or state['candidates'] or state.get('canUndoSpell')),state
            for cmd in ('6','4','4','2','6'):
                result=await service.action(second['token'],cmd)
            assert '你好' in result['context']['candidates'],result
            assert (await service.close(second['token'],True)).get('warm')
            await asyncio.sleep(1.5); assert service.child is None
            print(f'PASS real Rime reuse / session isolation / idle expiry; cold {cold:.1f} ms, warm {warm:.1f} ms (local Linux only)')
        finally: await service.shutdown()
asyncio.run(main())
