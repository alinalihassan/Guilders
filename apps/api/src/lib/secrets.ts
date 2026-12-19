/**
 * Keys people bring themselves (a broker key, a bank app's private key) are encrypted before they
 * are stored, so a copy of the database alone can't open anyone's accounts.
 */
const PREFIX = "enc:v1:";

async function encryptionKey(): Promise<CryptoKey> {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    "HKDF",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(),
      info: new TextEncoder().encode("guilders provider secrets"),
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function sealSecret(value: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await encryptionKey(),
    new TextEncoder().encode(value),
  );
  return PREFIX + Buffer.concat([iv, new Uint8Array(data)]).toString("base64");
}

/** Reads a stored secret. Ones saved before encryption are returned as they are. */
export async function openSecret(stored: string): Promise<string> {
  if (!stored.startsWith(PREFIX)) return stored;
  const bytes = new Uint8Array(Buffer.from(stored.slice(PREFIX.length), "base64"));
  try {
    const data = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.slice(0, 12) },
      await encryptionKey(),
      bytes.slice(12),
    );
    return new TextDecoder().decode(data);
  } catch {
    throw new Error("The saved key can't be read any more. Disconnect and connect again.");
  }
}
