import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export interface AppConfig {
  port: number;
  host: string;
  dbPath: string;
  encryptionKey: Buffer;
  allowedOrigins: string[];
  isProduction: boolean;
  sessionTtlMs: number;
  consentVersion: string;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.resolve(__dirname, '..', 'data');

function loadOrCreateDevKey(dataDir: string): Buffer {
  fs.mkdirSync(dataDir, { recursive: true });
  const keyFile = path.join(dataDir, '.dev_key');
  if (fs.existsSync(keyFile)) {
    const raw = fs.readFileSync(keyFile, 'utf8').trim();
    const buf = Buffer.from(raw, 'base64');
    if (buf.length === 32) return buf;
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(keyFile, generated.toString('base64'), { mode: 0o600 });
  return generated;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const isProduction = process.env.NODE_ENV === 'production';
  const port = overrides.port ?? Number(process.env.PORT ?? 3001);
  const host = overrides.host ?? process.env.HOST ?? '0.0.0.0';
  const dbPath =
    overrides.dbPath ??
    process.env.PERIODPAL_DB_PATH ??
    path.join(DEFAULT_DATA_DIR, 'periodpal.sqlite');

  let encryptionKey = overrides.encryptionKey;
  if (!encryptionKey) {
    const envKey = process.env.PERIODPAL_ENCRYPTION_KEY;
    if (envKey) {
      const parsed = Buffer.from(envKey, 'base64');
      if (parsed.length !== 32) {
        throw new Error('PERIODPAL_ENCRYPTION_KEY must be a base64-encoded 32-byte key.');
      }
      encryptionKey = parsed;
    } else if (isProduction) {
      throw new Error('PERIODPAL_ENCRYPTION_KEY is required in production mode.');
    } else {
      encryptionKey = loadOrCreateDevKey(path.dirname(dbPath === ':memory:' ? DEFAULT_DATA_DIR : dbPath));
    }
  }

  const allowedOrigins =
    overrides.allowedOrigins ??
    (process.env.ALLOWED_ORIGINS
      ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
      : []);

  return {
    port,
    host,
    dbPath,
    encryptionKey,
    allowedOrigins,
    isProduction,
    sessionTtlMs: overrides.sessionTtlMs ?? 7 * 24 * 60 * 60 * 1000, // 7 days
    consentVersion: overrides.consentVersion ?? '1.0',
  };
}
