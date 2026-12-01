import type { Locale } from "./i18n.ts";
import { packForLayout } from "./languages.ts";
import { clamp } from "../layout/geometry.ts";

export type Frame = { x: number; y: number; width: number; height: number };
export type Settings = {
  enabled: boolean;
  layout: "native" | "t9";
  interaction?: "touch" | "controller";
  learning: boolean;
  locale?:Locale;
  opacity?: number;
  autoAvoid?: boolean;
  autoOpen?: boolean;
  packId?: string; // Legacy settings omit this; resolved from layout until explicitly selected.
  native: Frame;
  t9: Frame;
};

const key = "deckfloat.m1.settings.v1";
export const defaultOpacity = 70;
const appearanceVersion = 2;
export function appearanceAlpha(value: number | undefined) {
  const panel = typeof value === "number" && Number.isFinite(value) ? clamp(value,20,100)/100 : defaultOpacity/100;
  // Keep key backgrounds more opaque than the surrounding panel. One slider,
  // 70% panel => 80% key; 100% panel => 100% key. Text remains opaque.
  const keys = Math.round((panel+(1-panel)/3)*10000)/10000;
  return {panel,keys};
}
export const defaults: Settings = {
  enabled: false, layout: "native", learning: false, opacity: defaultOpacity, autoAvoid: true, autoOpen: true,
  native: { x: 0.94, y: 0.85, width: 880, height: 315 },
  t9: { x: 0.94, y: 0.80, width: 320, height: 280 },
};

function readFrame(input: unknown, base: Frame): Frame {
  if (!input || typeof input !== "object") return { ...base };
  const raw = input as Partial<Frame>;
  const bounded = (value: number | undefined, fallback: number, min: number, max: number) =>
    typeof value === "number" && Number.isFinite(value) ? clamp(value, min, max) : fallback;
  return { x: bounded(raw.x, base.x, 0, 1), y: bounded(raw.y, base.y, 0, 1),
    width: bounded(raw.width, base.width, 240, 2400), height: bounded(raw.height, base.height, 220, 1200) };
}

export function loadSettings(storage: Pick<Storage, "getItem">): Settings {
  try {
    const raw = JSON.parse(storage.getItem(key) ?? "null");
    if (raw?.version === 1) {
      const layout = raw.layout === "t9" ? "t9" : "native";
      const pack = packForLayout(layout, raw.packId);
      return {
        enabled: raw.enabled === true, layout, ...(layout === "t9" && raw.interaction === "controller" ? {interaction: "controller" as const} : raw.interaction === "touch" ? {interaction: "touch" as const} : {}), learning: raw.learning === true, ...(raw.locale==="en"||raw.locale==="zh-CN"?{locale:raw.locale}:{}),
        // Older versions persisted the default 55 without tracking whether it
        // was manually chosen. Migrate that value once; retain other custom values.
        opacity: raw.appearanceVersion !== appearanceVersion && raw.opacity === 55 ? defaultOpacity : (typeof raw.opacity === "number" && Number.isFinite(raw.opacity) ? clamp(raw.opacity,20,100) : defaultOpacity),
        autoAvoid: raw.autoAvoid !== false,
        autoOpen: raw.autoOpen !== false,
        ...(raw.packId === pack.id ? { packId: pack.id } : {}),
        native: readFrame(raw.native, defaults.native), t9: readFrame(raw.t9, defaults.t9),
      };
    }
  } catch { /* Missing storage or stale data. */ }
  return { ...defaults, native: { ...defaults.native }, t9: { ...defaults.t9 } };
}

export function saveSettings(storage: Pick<Storage, "setItem">, settings: Settings) {
  try { storage.setItem(key, JSON.stringify({ ...settings, version: 1, appearanceVersion })); } catch { /* Session-only in this window. */ }
}

export function viewportFrame(frame: Frame, viewport: { width: number; height: number },
    minimum: { width: number; height: number }) {
  const width = Math.min(viewport.width, Math.max(minimum.width, frame.width));
  const height = Math.min(viewport.height, Math.max(minimum.height, frame.height));
  return { width, height, left: frame.x * (viewport.width - width), top: frame.y * (viewport.height - height) };
}
