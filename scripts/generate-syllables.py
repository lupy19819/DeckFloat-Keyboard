"""Reproduce the pinyin inventory embedded in src/product/spelling.ts."""
from pathlib import Path
import json
import re
root=Path(__file__).resolve().parents[1]
weights={}
for line in (root/'third-party/rime-ice-syllables/8105.dict.yaml').read_text().splitlines():
    parts=line.split('\t')
    if len(parts)>=3 and re.fullmatch('[a-z]{1,7}',parts[1]):
        try: weights[parts[1]]=weights.get(parts[1],0)+int(parts[2])
        except ValueError: pass
path=root/'src/product/spelling.ts'
source=path.read_text()
line='const syllables = '+json.dumps(sorted(weights,key=lambda k:(-weights[k],k)))+' as readonly string[];'
source=re.sub(r'^const syllables = .*?;$',lambda _:line,source,flags=re.M)
path.write_text(source)
