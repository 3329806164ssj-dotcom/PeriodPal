import { gcm } from '@noble/ciphers/aes';
import { pbkdf2Async } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha2';

/**
 * Unified PBKDF2-SHA256 + AES-256-GCM cryptography helper.
 *
 * - Prefers native Web Crypto (`window.crypto.subtle`) in secure contexts (HTTPS / localhost).
 * - Falls back seamlessly to audited pure-JS @noble/hashes + @noble/ciphers on insecure HTTP LAN
 *   origins (e.g. mobile phone testing at http://192.168.x.x:5173) with 100% identical wire format.
 */

export const KDF_ITERATIONS = 120_000;

export function isNativeWebCryptoAvailable(): boolean {
  return Boolean(globalThis.crypto && globalThis.crypto.subtle);
}

export function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(out);
    return out;
  }
  throw new Error('当前浏览器缺少安全随机数生成器（crypto.getRandomValues），无法安全加密数据。');
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

function toArrayBuffer(view: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return copy.buffer;
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  if (isNativeWebCryptoAvailable()) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', toArrayBuffer(data));
    return bytesToHex(new Uint8Array(digest));
  }
  return bytesToHex(sha256(data));
}

export async function deriveKeyBytes(
  password: string,
  salt: Uint8Array,
  iterations: number = KDF_ITERATIONS,
): Promise<Uint8Array> {
  const passBytes = new TextEncoder().encode(password);
  if (isNativeWebCryptoAvailable()) {
    const baseKey = await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(passBytes),
      { name: 'PBKDF2' },
      false,
      ['deriveBits'],
    );
    const bits = await globalThis.crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: toArrayBuffer(salt),
        iterations,
        hash: 'SHA-256',
      },
      baseKey,
      256,
    );
    return new Uint8Array(bits);
  }
  return pbkdf2Async(sha256, passBytes, salt, { c: iterations, dkLen: 32 });
}

export interface EncryptedBlob {
  ivB64: string;
  ciphertextB64: string; // ciphertext || 16-byte GCM auth tag (matches Web Crypto format)
}

export async function encryptAesGcm(plaintext: string, keyBytes: Uint8Array): Promise<EncryptedBlob> {
  const iv = randomBytes(12);
  const data = new TextEncoder().encode(plaintext);

  if (isNativeWebCryptoAvailable()) {
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(keyBytes),
      { name: 'AES-GCM' },
      false,
      ['encrypt'],
    );
    const encrypted = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      cryptoKey,
      toArrayBuffer(data),
    );
    return {
      ivB64: bytesToBase64(iv),
      ciphertextB64: bytesToBase64(new Uint8Array(encrypted)),
    };
  }

  const cipher = gcm(keyBytes, iv);
  const encrypted = cipher.encrypt(data);
  return {
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(encrypted),
  };
}

export async function decryptAesGcm(blob: EncryptedBlob, keyBytes: Uint8Array): Promise<string> {
  const iv = base64ToBytes(blob.ivB64);
  const ciphertext = base64ToBytes(blob.ciphertextB64);

  if (isNativeWebCryptoAvailable()) {
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(keyBytes),
      { name: 'AES-GCM' },
      false,
      ['decrypt'],
    );
    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      cryptoKey,
      toArrayBuffer(ciphertext),
    );
    return new TextDecoder().decode(decrypted);
  }

  const cipher = gcm(keyBytes, iv);
  const decrypted = cipher.decrypt(ciphertext);
  return new TextDecoder().decode(decrypted);
}
