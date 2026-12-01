"""Local Rime spelling adapter for the existing RC.1 numeric-only binary."""
from pathlib import Path
import re

SPELL = re.compile(r"spell ([a-z2-9']{1,64})")
ALPHABET = "abcdefghijklmnopqrstuvwxyz23456789'"
LUA = r"""
local alphabet = "abcdefghijklmnopqrstuvwxyz23456789'"
local function init(env) env.df_buf = nil end
local function func(key, env)
  local ctx = env.engine.context
  local repr = key:repr()
  if repr == 'Page_Up' and ctx.input == '' then env.df_buf = ''; return 1 end
  if env.df_buf ~= nil then
    if repr == 'space' then
      local s = env.df_buf; env.df_buf = nil
      if #s == 0 or #s % 2 ~= 0 then return 1 end
      local result = {}
      for i=1,#s,2 do
        local n = (tonumber(s:sub(i,i))-1)*9 + tonumber(s:sub(i+1,i+1))
        if n > #alphabet then return 1 end
        result[#result+1] = alphabet:sub(n,n)
      end
      ctx:push_input(table.concat(result)); return 1
    end
    if repr:match('^[1-9]$') and #env.df_buf < 128 then env.df_buf = env.df_buf .. repr; return 1 end
    env.df_buf = nil
    return 1
  end
  return 2
end
return {init=init, func=func}
"""

def prepare(state: Path, learning: bool):
    lua = state / "lua"
    lua.mkdir(mode=0o700, exist_ok=True)
    (lua / "df_spell.lua").write_text(LUA, encoding="utf-8")
    patch = "patch:\n  'engine/processors/@before 0': lua_processor@*df_spell\n  menu/page_size: 16\n"
    if not learning:
        patch += "  translator/enable_user_dict: false\n"
    (state / "t9.custom.yaml").write_text(patch, encoding="utf-8")

def spell_commands(value):
    if not SPELL.fullmatch("spell " + value):
        raise ValueError("spelling")
    codes = []
    for char in value:
        index = ALPHABET.index(char)
        codes.extend((str(index // 9 + 1), str(index % 9 + 1)))
    return ["clear", "prev", *codes, "space"]

def clean_preedit(value):
    if not isinstance(value, str): return ""
    raw = re.sub(r"\s+", "", value.lower())
    return raw if re.fullmatch(r"[a-z2-9']{1,64}", raw) else ""
