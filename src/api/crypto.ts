/** Lowercase hex SHA-1 of a UTF-8 string, through Web Crypto (OVH API signatures are SHA-1 based). */
export async function sha1Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
