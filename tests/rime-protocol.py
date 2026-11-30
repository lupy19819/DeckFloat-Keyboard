"""Exercise the persistent C session without a browser or Steam."""
import json
import subprocess
import sys

commands = [
    "state", *"6442662", "back", "back", "next", "prev", "select 0",
    *"38236", "space", "back", *"98384", "clear", "unknown",
]
result = subprocess.run(sys.argv[1:], input="\n".join(commands) + "\n", text=True,
                        encoding="utf-8", stdout=subprocess.PIPE, timeout=300, check=True)
rows = [json.loads(line) for line in result.stdout.splitlines()]
assert len(rows) == len(commands)
assert "你好吗" in rows[7]["candidates"]
assert "你好" in rows[9]["candidates"]
assert rows[10]["page"] == 1
assert rows[11]["page"] == 0
assert rows[12]["commit"] == "你好"
assert rows[18]["commit"] == "副本"
assert not rows[19]["ok"]
assert "组队" in rows[24]["candidates"]
assert rows[25]["preedit"] == "" and not rows[25]["candidates"]
assert rows[25]["lastPage"]
assert not rows[26]["ok"]
print("PASS Rime C protocol: continuous input, paging, selection, space, backspace, clear")
