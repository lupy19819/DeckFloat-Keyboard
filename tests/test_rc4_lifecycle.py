import asyncio
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from py_modules.decky_ime import RimeChild
from py_modules.language_packs import CHINESE, NATIVE, resolve_pack
from test_decky_ime import stage_helper

class TestWarm(unittest.IsolatedAsyncioTestCase):
    async def test_registry(self):
        self.assertEqual(resolve_pack(CHINESE.id), CHINESE)
        self.assertEqual(resolve_pack(NATIVE.id), NATIVE)
        for value in ('../runtime', 'ja-JP', [], None):
            self.assertIsNone(resolve_pack(value))
            self.assertEqual(await RimeChild().open(False, pack_id=value), {'status':'unavailable'})

    async def test_reuse_clear_stale_expire_and_learning(self):
        service = RimeChild()
        service.IDLE_SECONDS = .15
        with tempfile.TemporaryDirectory() as folder:
            base = Path(folder); runtime = base / 't9-runtime'
            stage_helper(runtime, '#!/usr/bin/env python3\nimport sys,json\ns=""\nfor line in sys.stdin:\n c=line.strip()\n if c=="clear":s=""\n elif c.isdigit():s+=c\n print(json.dumps(dict(ok=True,preedit=s,commit="",candidates=["x"] if s else [])),flush=True)\n')
            with patch('py_modules.decky_ime.runtime_paths', return_value=(base,runtime)), patch('py_modules.decky_ime.platform.system',return_value='Linux'), patch('py_modules.decky_ime.platform.machine',return_value='x86_64'):
                try:
                    first=await service.open(False,'a'*32); proc=service.child
                    self.assertEqual((await service.action(first['token'],'4'))['context']['preedit'],'4')
                    self.assertTrue((await service.close(first['token'],True))['warm'])
                    self.assertIsNone(service.token)
                    self.assertEqual((await service.action(first['token'],'4'))['status'],'stale')
                    second=await service.open(False,'b'*32)
                    self.assertTrue(second['reused']); self.assertIs(service.child,proc)
                    self.assertNotEqual(first['token'],second['token'])
                    self.assertEqual((await service.action(second['token'],'state'))['context']['preedit'],'')
                    await service.close(first['token'],True); self.assertEqual(service.token,second['token'])
                    await service.close(second['token'],True)
                    third=await service.open(True,'c'*32)
                    self.assertIsNot(service.child,proc); self.assertNotIn('reused',third)
                    await service.close(third['token'],True)
                    await asyncio.sleep(.3); self.assertIsNone(service.child)
                    fourth=await service.open(False,'d'*32)
                    await service.close(fourth['token'],True); await service.purge_idle(); self.assertIsNone(service.child)
                finally: await service.shutdown()
