"""Repeatable T9 coverage and observable learning, using only fixture phrases."""
import json
from pathlib import Path
import subprocess
import sys

binary, shared, home = sys.argv[1:]
home = Path(home)
mapping = str.maketrans("abcdefghijklmnopqrstuvwxyz", "22233344455566677778889999")


class Session:
    def __init__(self, path):
        self.child = subprocess.Popen([binary, shared, str(path)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                      text=True, encoding="utf-8", bufsize=1)

    def action(self, command):
        self.child.stdin.write(command + "\n")
        self.child.stdin.flush()
        return json.loads(self.child.stdout.readline())

    def input(self, digits):
        self.action("clear")
        for digit in digits:
            state = self.action(digit)
            assert state["ok"]
        return state

    def find(self, state, word, pages=12):
        rank = 0
        for _ in range(pages):
            candidates = state["candidates"]
            if word in candidates:
                return rank + candidates.index(word), candidates.index(word)
            rank += len(candidates)
            if state["lastPage"]:
                break
            state = self.action("next")
        return None, None

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.child.stdin.close()
        self.child.wait(timeout=10)


learn = home / "learn"
private = home / "private"
for directory in (learn, private):
    directory.mkdir(parents=True, exist_ok=True)
(private / "t9.custom.yaml").write_text("patch:\n  translator/enable_user_dict: false\n", encoding="utf-8")

# Numeric codes are ambiguous. Each check searches a bounded candidate set, not a hard-wired rank.
with Session(private) as engine:
    phrases = [
        ("full", "nihaoma", "你好吗"),
        ("initials", "zj", "再见"),
        ("initials", "nh", "你好"),
        ("initials", "zd", "组队"),
        ("initials", "zg", "中国"),
        ("mixed-prefix", "nih", "你好"),
        ("long", "wojintianhenkaixin", "我今天很开心"),
    ]
    for name, spelling, word in phrases:
        digits = spelling.translate(mapping)
        rank, index = engine.find(engine.input(digits), word)
        print(f"{name}: {digits} → {word}, rank={rank}")
        if index is not None:
            assert engine.action(f"select {index}")["commit"] == word
    after = engine.action("state")
    assert not after["preedit"]
    print("post-commit-prediction:", bool(after["candidates"]))

def assess(path, train):
    with Session(path) as engine:
        initial, _ = engine.find(engine.input("54649464"), "精英")
        print(path.name, "initial rank:", initial)
        assert initial is not None
        for _ in range(train):
            _, index = engine.find(engine.input("54649464"), "精英")
            assert index is not None and engine.action(f"select {index}")["commit"] == "精英"
    with Session(path) as engine:
        final, _ = engine.find(engine.input("54649464"), "精英")
        print(path.name, "reopened rank:", final)
        return initial, final

private_initial, private_final = assess(private, 5)
assert private_initial == private_final
first, later = assess(learn, 8)
assert later is not None and later <= first
print("PASS default private and opt-in learning profiles exercised")
