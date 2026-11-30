export type Challenge = { status: string; id?: string; publicKey?: string };
export type CredentialResult = { status: string };
const beginFailures = new Set(["environment", "openssl_missing", "openssl_timeout", "openssl_keygen"]);
const saveResults = new Set(["saved", "format", "auth", "rate", "network", "permissions", "environment", "storage", "expired", "decrypt", "openssl_timeout", "net_cert", "net_tls", "net_dns", "net_timeout", "net_connect", "net_proxy", "net_http", "net_response"]);
export async function importCredential(value: string, crypto: Crypto | undefined,
  begin: () => Promise<Challenge>, save: (id: string, encrypted: string) => Promise<CredentialResult>): Promise<CredentialResult> {
  const token = value.trim();
  if (token.length > 190 || !/^github_pat_[A-Za-z0-9_]{20,179}$/.test(token)) return {status:"format"};
  // Decky logs RPC arguments. Never send a plaintext token, even as a fallback.
  if (!crypto?.subtle) return {status:"crypto"};
  let response: Challenge;
  try { response = await begin(); } catch { return {status:"begin_rpc"}; }
  if (response?.status !== "ready") return {status:beginFailures.has(response?.status) ? response.status : "begin_response"};
  if (typeof response.id !== "string" || typeof response.publicKey !== "string" || !response.id || !response.publicKey) return {status:"begin_response"};
  let encoded: string;
  try {
    const publicKey = await crypto.subtle.importKey("spki", Uint8Array.from(atob(response.publicKey), ch => ch.charCodeAt(0)),
      {name:"RSA-OAEP", hash:"SHA-256"}, false, ["encrypt"]);
    const encrypted = await crypto.subtle.encrypt({name:"RSA-OAEP"}, publicKey, new TextEncoder().encode(token));
    encoded = btoa(String.fromCharCode(...new Uint8Array(encrypted)));
  } catch { return {status:"encrypt"}; }
  try {
    const result = await save(response.id, encoded);
    return {status:saveResults.has(result?.status) ? result.status : "save_response"};
  } catch { return {status:"save_rpc"}; }
}
