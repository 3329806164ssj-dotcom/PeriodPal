/**
 * Pure Web Crypto utilities compatible with Cloudflare Workers (workerd) and Node 22+.
 * IMPORTANT: Cloudflare Workers enforces a hard ceiling of 100,000 PBKDF2 iterations.
 */
export const WORKER_PBKDF2_ITERATIONS = 100_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function toArrayBuffer(view: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return copy.buffer;
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export async function hashPasswordPbkdf2(
  password: string,
  existingSaltB64?: string,
): Promise<{ hashB64: string; saltB64: string }> {
  const salt = existingSaltB64
    ? base64ToBytes(existingSaltB64)
    : crypto.getRandomValues(new Uint8Array(16));
  const passBytes = new TextEncoder().encode(password);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(passBytes),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: WORKER_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return {
    hashB64: bytesToBase64(new Uint8Array(bits)),
    saltB64: bytesToBase64(salt),
  };
}

export async function verifyPasswordPbkdf2(
  password: string,
  expectedHashB64: string,
  saltB64: string,
): Promise<boolean> {
  const { hashB64 } = await hashPasswordPbkdf2(password, saltB64);
  return constantTimeEqual(base64ToBytes(hashB64), base64ToBytes(expectedHashB64));
}

export function generateSessionToken(): string {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashSessionToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', toArrayBuffer(data));
  return bytesToBase64Url(new Uint8Array(digest));
}

function parseEncryptionKey(base64Key: string): Uint8Array {
  const raw = base64ToBytes(base64Key.trim());
  if (raw.length !== 32) {
    throw new Error('PERIODPAL_ENCRYPTION_KEY must be a base64-encoded 32-byte key.');
  }
  return raw;
}

export interface ServerEncryptedPayload {
  ciphertextB64: string;
  ivB64: string;
  tagB64: string;
}

export async function encryptAtRest(
  plaintext: string,
  base64Key: string,
): Promise<ServerEncryptedPayload> {
  const keyBytes = parseEncryptionKey(base64Key);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  );
  const encoded = new TextEncoder().encode(plaintext);
  const combined = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      cryptoKey,
      toArrayBuffer(encoded),
    ),
  );
  // Split trailing 16-byte GCM tag to match apps/api schema format
  const splitAt = combined.length - 16;
  const ciphertext = combined.subarray(0, splitAt);
  const tag = combined.subarray(splitAt);
  return {
    ciphertextB64: bytesToBase64(ciphertext),
    ivB64: bytesToBase64(iv),
    tagB64: bytesToBase64(tag),
  };
}

export async function decryptAtRest(
  payload: ServerEncryptedPayload,
  base64Key: string,
): Promise<string> {
  const keyBytes = parseEncryptionKey(base64Key);
  const iv = base64ToBytes(payload.ivB64);
  const ciphertext = base64ToBytes(payload.ciphertextB64);
  const tag = base64ToBytes(payload.tagB64);
  const combined = new Uint8Array(ciphertext.length + tag.length);
  combined.set(ciphertext, 0);
  combined.set(tag, ciphertext.length);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'AES-GCM' },
    false,
    ['decrypt'],
  );
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    cryptoKey,
    toArrayBuffer(combined),
  );
  return new TextDecoder().decode(decrypted);
}
