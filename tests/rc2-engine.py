"""JSON-lines test bridge for the real RimeChild; never installed as a service."""
import asyncio
import json
from pathlib import Path
import sys
import tempfile
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from py_modules.decky_ime import RimeChild

async def main():
    runtime = Path(sys.argv[1]).resolve()
    with tempfile.TemporaryDirectory() as directory, patch('py_modules.decky_ime.runtime_paths', return_value=(Path(directory),runtime)):
        service=RimeChild()
        try:
            for line in sys.stdin:
                request=json.loads(line)
                method=request['method']
                assert method in {'open','action','close','cancel'}
                result=await getattr(service,method)(*request['args'])
                print(json.dumps(result,ensure_ascii=False),flush=True)
        finally:
            await service.shutdown()
asyncio.run(main())
