/** Versioned, built-in language registry. No executable third-party manifests are loaded. */
export type LanguagePack = Readonly<{
  id: string; apiVersion: 1; locale: string; label: string;
  layout: "native" | "t9"; engine: "steam" | "rime-t9";
  requiresRuntime: boolean;
}>;
export const nativePack = { id: "steam-native", apiVersion: 1, locale: "und", label: "Steam 原生语言", layout: "native", engine: "steam", requiresRuntime: false } as const satisfies LanguagePack;
export const chinesePack = { id: "zh-Hans-t9", apiVersion: 1, locale: "zh-Hans", label: "简体中文 · 九键拼音", layout: "t9", engine: "rime-t9", requiresRuntime: true } as const satisfies LanguagePack;
export const languagePacks: readonly LanguagePack[] = Object.freeze([Object.freeze(nativePack), Object.freeze(chinesePack)]);
export function packForLayout(layout: string, preferred?: string): LanguagePack {
  return languagePacks.find(pack => pack.id === preferred && pack.layout === layout) ??
    languagePacks.find(pack => pack.layout === layout) ?? nativePack;
}
