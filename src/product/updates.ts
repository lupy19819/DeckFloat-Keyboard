// Decky's loader-level install route opens its own confirmation dialog.
export type UpdateOffer = { status: string; current: string; version?: string; sha256?: string; notes?: string; size?: number };
export type PreparedUpdate = { status: string; path?: string; sha256?: string; version?: string };
type Loader = { call?: (route: string, ...args: unknown[]) => Promise<unknown> };
export async function requestInstall(host: unknown, offer: UpdateOffer, result: PreparedUpdate) {
  const loader = (host as { DeckyBackend?: Loader }).DeckyBackend;
  if (offer.status !== "available" || result.status !== "ready" || !result.path?.startsWith("/") || !/^[a-f0-9]{64}$/.test(result.sha256 ?? "") || result.sha256 !== offer.sha256 || result.version !== offer.version || !result.path.endsWith(`/${result.sha256}.zip`) || typeof loader?.call !== "function") return false;
  await loader.call("utilities/install_plugin", `file://${result.path}`, "DeckFloat Keyboard M0", result.version, result.sha256, 2);
  return true;
}
