import crypto from 'node:crypto';

const SCRYPT_KEYLEN = 64;
const SCRYPT_COST = 16384;

export interface PasswordHashResult {
  hashB64: string;
  saltB64: string;
}

export async function hashPassword(password: string): Promise<PasswordHashResult> {
  const salt = crypto.randomBytes(16);
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_COST, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return {
    hashB64: derived.toString('base64'),
    saltB64: salt.toString('base64'),
  };
}

export async function verifyPassword(
  password: string,
  expectedHashB64: string,
  saltB64: string,
): Promise<boolean> {
  const salt = Buffer.from(saltB64, 'base64');
  const expected = Buffer.from(expectedHashB64, 'base64');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, expected.length, { N: SCRYPT_COST, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('base64url');
}

export interface ServerEncryptedPayload {
  ciphertextB64: string;
  ivB64: string;
  tagB64: string;
}

/**
 * Wraps a JSON string with server-side AES-256-GCM encryption at rest.
 * Used as defense-in-depth over client-side E2EE envelopes.
 */
export function encryptAtRest(plaintext: string, key: Buffer): ServerEncryptedPayload {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ciphertextB64: encrypted.toString('base64'),
    ivB64: iv.toString('base64'),
    tagB64: tag.toString('base64'),
  };
}

export function decryptAtRest(payload: ServerEncryptedPayload, key: Buffer): string {
  const iv = Buffer.from(payload.ivB64, 'base64');
  const tag = Buffer.from(payload.tagB64, 'base64');
  const ciphertext = Buffer.from(payload.ciphertextB64, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}
