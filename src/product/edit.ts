import type { Context } from "./t9.ts";

export type EditIO = {
  current(): boolean;
  action(command: string): Promise<{ status: string; context?: Context }>;
  commit(text: string, editing?: boolean): boolean;
  paste?(): boolean;
};
export type EditResult = { context: Context; notice: string };

// Never apply a delayed engine response to a different Steam input session.
// A literal during composition selects the first visible candidate explicitly.
// If Rime only resolves a segment, retain the remainder and ask for confirmation.
export async function applyKey(context: Context, value: string, action: boolean, io: EditIO): Promise<EditResult | undefined> {
  if (!io.current()) return;
  const finish = (next: Context, notice = "") => ({ context: next, notice });
  function send(text: string, editing = false) {
    if (!io.current()) return false;
    if (!io.commit(text, editing)) throw new Error("commit");
    return true;
  }
  async function request(command: string) {
    if (!io.current()) return;
    const result = await io.action(command);
    if (!io.current()) return;
    if (result.status !== "ready" || !result.context) throw new Error("engine");
    return result.context;
  }

  if (!action) {
    if (!context.preedit) return send(value) ? finish(context) : undefined;
    if (!context.candidates.length) return finish(context, "先选词或清空");
    const next = await request("select 0");
    if (!next) return;
    if (next.preedit || !next.commit) {
      if (next.commit && !send(next.commit)) return;
      return finish(next, "先完成拼音");
    }
    return send(next.commit + value) ? finish(next) : undefined;
  }

  const composing = Boolean(context.preedit);
  // Single-stick RB commits the explicitly selected candidate plus one space.
  // A partial conversion must not insert space ahead of unresolved preedit.
  if (value.startsWith("select-space ")) {
    const index=Number(value.slice(13));
    if(!composing||!Number.isInteger(index)||index<0||index>=context.candidates.length)return finish(context,"请先选词");
    const next=await request("select "+index);
    if(!next)return;
    if(next.commit&&!send(next.commit+(next.preedit?"":" ")))return;
    return finish(next,next.preedit||!next.commit?"先完成拼音":"");
  }
  if (value === "paste") {
    if (composing) return finish(context, "请先选词或重输，再粘贴");
    if (!io.current()) return;
    return finish(context, io.paste?.() ? "" : "粘贴不可用，可切换原生键盘");
  }
  // Explicit return confirms a composition first; never submits the chat on that same press.
  if (value === "enter") {
    if (!composing) return send("Enter", true) ? finish(context) : undefined;
    if (!context.candidates.length) return finish(context, "请先选词或重输");
    const next = await request("select 0");
    if (!next) return;
    if (next.commit && !send(next.commit)) return;
    return finish(next);
  }
  if (value === "back" && context.canUndoSpell) {
    const next = await request("unspell");
    if (!next) return;
    if (next.commit) throw new Error("unexpected undo commit");
    return finish(next);
  }
  const next = await request(value);
  if (!next) return;
  if (value === "clear" && next.commit) throw new Error("unexpected reset commit");
  if (next.commit) {
    if (!send(next.commit)) return;
  } else if (!next.ok && !composing && value === "back") {
    if (!send("Backspace", true)) return;
  } else if (!next.ok && !composing && value === "space") {
    if (!send(" ")) return;
  }
  return finish(next, !next.ok && composing ? "请先选词" : "");
}
