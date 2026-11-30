export type Challenge = { status: string; id?: string; publicKey?: string };
export type CredentialResult = { status: string };
export async function importCredential(value: string, crypto: Crypto | undefined,
  begin: () => Promise<Challenge>, save: (id: string, encrypted: string) => Promise<CredentialResult>): Promise<CredentialResult> {
  const token = value.trim();
  if (token.length > 190 || !/^github_pat_[A-Za-z0-9_]{20,179}$/.test(token)) return {status:"format"};
  // Decky logs RPC arguments. Never send a plaintext token, even as a fallback.
  if (!crypto?.subtle) return {status:"crypto"};
  try {
    const response = await begin();
    if (response.status !== "ready" || !response.id || !response.publicKey) return {status:"unavailable"};
    const publicKey = await crypto.subtle.importKey("spki", Uint8Array.from(atob(response.publicKey), ch => ch.charCodeAt(0)),
      {name:"RSA-OAEP", hash:"SHA-256"}, false, ["encrypt"]);
    const encrypted = await crypto.subtle.encrypt({name:"RSA-OAEP"}, publicKey, new TextEncoder().encode(token));
    return await save(response.id, btoa(String.fromCharCode(...new Uint8Array(encrypted))));
  } catch { return {status:"unavailable"}; }
}
