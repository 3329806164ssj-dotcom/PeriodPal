import {
  validateDisplayName,
  validateEmail,
  validatePassword,
  type EncryptedSyncEnvelope,
  type UserHealthData,
  type UserProfile,
} from '@periodpal/core';
import {
  base64ToBytes,
  bytesToBase64,
  constantTimeEqual,
  decryptAesGcm,
  deriveKeyBytes,
  encryptAesGcm,
  KDF_ITERATIONS,
  randomBytes,
  sha256Hex,
} from './crypto';
import { safeLog } from './logger';

/**
 * Local-first encrypted multi-user vault backed by IndexedDB.
 *
 * Security invariants:
 * - Each user has a unique random salt and AES-256-GCM encrypted vault blob keyed by `userId`.
 * - User A can never decrypt or access User B's vault blob.
 * - Passwords are never stored in plaintext (only PBKDF2-SHA256 verifier with separate salt).
 * - Decrypted data and vault key live only in memory (and ephemeral tab-scoped sessionStorage
 *   while unlocked, wiped immediately on logout or tab close).
 */

const DB_NAME = 'periodpal_vault_v1';
const DB_VERSION = 1;
const STORE_ACCOUNTS = 'accounts';
const STORE_VAULTS = 'vaults';
const STORE_SYNC_META = 'syncMeta';

const SESSION_KEY_USER = 'pp_active_user_id';
const SESSION_KEY_VAULT = 'pp_session_vault_key_b64';

export interface StoredLocalAccount extends UserProfile {
  passwordSaltB64: string;
  passwordVerifierB64: string;
  vaultSaltB64: string;
  iterations: number;
}

export interface StoredLocalVaultBlob {
  userId: string;
  ivB64: string;
  ciphertextB64: string;
  revision: number;
  updatedAt: string;
}

export interface LocalSyncMeta {
  userId: string;
  consentEnabled: boolean;
  consentVersion: string;
  consentedAt: string | null;
  revokedAt: string | null;
  lastSyncedAt: string | null;
  lastSyncedRevision: number;
  apiBaseUrl: string;
  cloudLinkedEmail: string | null;
}

export interface AccountSummary {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

export function createEmptyHealthData(): UserHealthData {
  return {
    schemaVersion: 1,
    periods: [],
    dailyLogs: [],
    customSymptomLibrary: [],
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultSyncMeta(userId: string): LocalSyncMeta {
  return {
    userId,
    consentEnabled: false,
    consentVersion: '1.0',
    consentedAt: null,
    revokedAt: null,
    lastSyncedAt: null,
    lastSyncedRevision: 0,
    apiBaseUrl: '',
    cloudLinkedEmail: null,
  };
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ACCOUNTS)) {
        const accounts = db.createObjectStore(STORE_ACCOUNTS, { keyPath: 'id' });
        accounts.createIndex('by_email', 'email', { unique: true });
      }
      if (!db.objectStoreNames.contains(STORE_VAULTS)) {
        db.createObjectStore(STORE_VAULTS, { keyPath: 'userId' });
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_META)) {
        db.createObjectStore(STORE_SYNC_META, { keyPath: 'userId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('无法打开本地加密存储数据库'));
  });
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('本地存储操作失败'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('本地存储事务失败'));
    tx.onabort = () => reject(tx.error ?? new Error('本地存储事务中止'));
  });
}

function generateLocalUserId(): string {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return `loc_${globalThis.crypto.randomUUID()}`;
  }
  return `loc_${Date.now()}_${bytesToBase64(randomBytes(9)).replace(/[^a-zA-Z0-9]/g, '')}`;
}

export function saveEphemeralSession(userId: string, vaultKey: Uint8Array): void {
  try {
    sessionStorage.setItem(SESSION_KEY_USER, userId);
    sessionStorage.setItem(SESSION_KEY_VAULT, bytesToBase64(vaultKey));
  } catch {
    // Ignore storage quota / private mode issues
  }
}

export function clearEphemeralSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY_USER);
    sessionStorage.removeItem(SESSION_KEY_VAULT);
  } catch {
    // Ignore
  }
}

export function readEphemeralSession(): { userId: string; vaultKey: Uint8Array } | null {
  try {
    const userId = sessionStorage.getItem(SESSION_KEY_USER);
    const keyB64 = sessionStorage.getItem(SESSION_KEY_VAULT);
    if (!userId || !keyB64) return null;
    const keyBytes = base64ToBytes(keyB64);
    if (keyBytes.length !== 32) return null;
    return { userId, vaultKey: keyBytes };
  } catch {
    return null;
  }
}

export async function listLocalAccounts(): Promise<AccountSummary[]> {
  const db = await openVaultDb();
  try {
    const tx = db.transaction(STORE_ACCOUNTS, 'readonly');
    const all = (await reqToPromise(tx.objectStore(STORE_ACCOUNTS).getAll())) as StoredLocalAccount[];
    return all
      .map((a) => ({
        id: a.id,
        email: a.email,
        displayName: a.displayName,
        createdAt: a.createdAt,
      }))
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  } finally {
    db.close();
  }
}

export async function getLocalAccount(userId: string): Promise<StoredLocalAccount | null> {
  const db = await openVaultDb();
  try {
    const tx = db.transaction(STORE_ACCOUNTS, 'readonly');
    const rec = (await reqToPromise(tx.objectStore(STORE_ACCOUNTS).get(userId))) as
      | StoredLocalAccount
      | undefined;
    return rec ?? null;
  } finally {
    db.close();
  }
}

async function getAccountByEmail(email: string): Promise<StoredLocalAccount | null> {
  const db = await openVaultDb();
  try {
    const tx = db.transaction(STORE_ACCOUNTS, 'readonly');
    const idx = tx.objectStore(STORE_ACCOUNTS).index('by_email');
    const rec = (await reqToPromise(idx.get(email))) as StoredLocalAccount | undefined;
    return rec ?? null;
  } finally {
    db.close();
  }
}

export async function registerLocalAccount(input: {
  email: string;
  password: string;
  displayName: string;
}): Promise<{
  account: StoredLocalAccount;
  vaultKey: Uint8Array;
  healthData: UserHealthData;
  syncMeta: LocalSyncMeta;
}> {
  const emailCheck = validateEmail(input.email);
  if (!emailCheck.ok) throw new Error(emailCheck.error);
  const nameCheck = validateDisplayName(input.displayName);
  if (!nameCheck.ok) throw new Error(nameCheck.error);
  const passCheck = validatePassword(input.password);
  if (!passCheck.ok) throw new Error(passCheck.error);

  const existing = await getAccountByEmail(emailCheck.value);
  if (existing) {
    throw new Error('该邮箱已在本设备创建账户，请直接登录');
  }

  const userId = generateLocalUserId();
  const nowIso = new Date().toISOString();
  const passwordSalt = randomBytes(16);
  const vaultSalt = randomBytes(16);

  const [passwordVerifier, vaultKey] = await Promise.all([
    deriveKeyBytes(passCheck.value, passwordSalt, KDF_ITERATIONS),
    deriveKeyBytes(passCheck.value, vaultSalt, KDF_ITERATIONS),
  ]);

  const emptyData = createEmptyHealthData();
  const encrypted = await encryptAesGcm(JSON.stringify(emptyData), vaultKey);

  const account: StoredLocalAccount = {
    id: userId,
    email: emailCheck.value,
    displayName: nameCheck.value,
    createdAt: nowIso,
    role: 'user',
    passwordSaltB64: bytesToBase64(passwordSalt),
    passwordVerifierB64: bytesToBase64(passwordVerifier),
    vaultSaltB64: bytesToBase64(vaultSalt),
    iterations: KDF_ITERATIONS,
  };

  const vaultBlob: StoredLocalVaultBlob = {
    userId,
    ivB64: encrypted.ivB64,
    ciphertextB64: encrypted.ciphertextB64,
    revision: 1,
    updatedAt: nowIso,
  };

  const syncMeta = createDefaultSyncMeta(userId);

  const db = await openVaultDb();
  try {
    const tx = db.transaction([STORE_ACCOUNTS, STORE_VAULTS, STORE_SYNC_META], 'readwrite');
    tx.objectStore(STORE_ACCOUNTS).add(account);
    tx.objectStore(STORE_VAULTS).put(vaultBlob);
    tx.objectStore(STORE_SYNC_META).put(syncMeta);
    await txDone(tx);
  } finally {
    db.close();
  }

  saveEphemeralSession(userId, vaultKey);
  safeLog.info('local_account_created');
  return { account, vaultKey, healthData: emptyData, syncMeta };
}

export async function loginLocalAccount(input: {
  email: string;
  password: string;
}): Promise<{
  account: StoredLocalAccount;
  vaultKey: Uint8Array;
  healthData: UserHealthData;
  syncMeta: LocalSyncMeta;
}> {
  const emailCheck = validateEmail(input.email);
  if (!emailCheck.ok) throw new Error('邮箱或密码不正确');
  const account = await getAccountByEmail(emailCheck.value);
  if (!account) throw new Error('该邮箱在本设备尚未注册账户');

  const derivedVerifier = await deriveKeyBytes(
    input.password,
    base64ToBytes(account.passwordSaltB64),
    account.iterations,
  );
  const expectedVerifier = base64ToBytes(account.passwordVerifierB64);
  if (!constantTimeEqual(derivedVerifier, expectedVerifier)) {
    throw new Error('邮箱或密码不正确');
  }

  const vaultKey = await deriveKeyBytes(
    input.password,
    base64ToBytes(account.vaultSaltB64),
    account.iterations,
  );

  const healthData = await loadDecryptedHealthData(account.id, vaultKey);
  const syncMeta = await getLocalSyncMeta(account.id);
  saveEphemeralSession(account.id, vaultKey);
  safeLog.info('local_account_unlocked');
  return { account, vaultKey, healthData, syncMeta };
}

export async function restoreEphemeralSession(): Promise<{
  account: StoredLocalAccount;
  vaultKey: Uint8Array;
  healthData: UserHealthData;
  syncMeta: LocalSyncMeta;
} | null> {
  const sess = readEphemeralSession();
  if (!sess) return null;
  const account = await getLocalAccount(sess.userId);
  if (!account) {
    clearEphemeralSession();
    return null;
  }
  try {
    const healthData = await loadDecryptedHealthData(account.id, sess.vaultKey);
    const syncMeta = await getLocalSyncMeta(account.id);
    return { account, vaultKey: sess.vaultKey, healthData, syncMeta };
  } catch {
    clearEphemeralSession();
    return null;
  }
}

export async function loadDecryptedHealthData(
  userId: string,
  vaultKey: Uint8Array,
): Promise<UserHealthData> {
  const db = await openVaultDb();
  try {
    const tx = db.transaction(STORE_VAULTS, 'readonly');
    const blob = (await reqToPromise(tx.objectStore(STORE_VAULTS).get(userId))) as
      | StoredLocalVaultBlob
      | undefined;
    if (!blob) return createEmptyHealthData();
    const plaintext = await decryptAesGcm(
      { ivB64: blob.ivB64, ciphertextB64: blob.ciphertextB64 },
      vaultKey,
    );
    const parsed = JSON.parse(plaintext) as UserHealthData;
    // Enforce strict userId ownership on loaded records
    return {
      schemaVersion: 1,
      periods: (parsed.periods ?? []).filter((p) => p.userId === userId),
      dailyLogs: (parsed.dailyLogs ?? []).filter((l) => l.userId === userId),
      customSymptomLibrary: Array.isArray(parsed.customSymptomLibrary)
        ? parsed.customSymptomLibrary.slice(0, 50)
        : [],
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
    };
  } finally {
    db.close();
  }
}

export async function saveEncryptedHealthData(
  userId: string,
  vaultKey: Uint8Array,
  data: UserHealthData,
): Promise<UserHealthData> {
  const nowIso = new Date().toISOString();
  // Defense in depth: scrub any record whose userId doesn't match active account
  const scoped: UserHealthData = {
    schemaVersion: 1,
    periods: data.periods.filter((p) => p.userId === userId),
    dailyLogs: data.dailyLogs.filter((l) => l.userId === userId),
    customSymptomLibrary: Array.from(new Set(data.customSymptomLibrary)).slice(0, 50),
    updatedAt: nowIso,
  };
  const encrypted = await encryptAesGcm(JSON.stringify(scoped), vaultKey);

  const db = await openVaultDb();
  try {
    const tx = db.transaction(STORE_VAULTS, 'readwrite');
    const store = tx.objectStore(STORE_VAULTS);
    const prev = (await reqToPromise(store.get(userId))) as StoredLocalVaultBlob | undefined;
    const nextBlob: StoredLocalVaultBlob = {
      userId,
      ivB64: encrypted.ivB64,
      ciphertextB64: encrypted.ciphertextB64,
      revision: (prev?.revision ?? 0) + 1,
      updatedAt: nowIso,
    };
    store.put(nextBlob);
    await txDone(tx);
  } finally {
    db.close();
  }
  return scoped;
}

export async function getLocalSyncMeta(userId: string): Promise<LocalSyncMeta> {
  const db = await openVaultDb();
  try {
    const tx = db.transaction(STORE_SYNC_META, 'readonly');
    const meta = (await reqToPromise(tx.objectStore(STORE_SYNC_META).get(userId))) as
      | LocalSyncMeta
      | undefined;
    return meta ?? createDefaultSyncMeta(userId);
  } finally {
    db.close();
  }
}

export async function saveLocalSyncMeta(meta: LocalSyncMeta): Promise<void> {
  const db = await openVaultDb();
  try {
    const tx = db.transaction(STORE_SYNC_META, 'readwrite');
    tx.objectStore(STORE_SYNC_META).put(meta);
    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function verifyLocalPassword(account: StoredLocalAccount, password: string): Promise<boolean> {
  const derived = await deriveKeyBytes(
    password,
    base64ToBytes(account.passwordSaltB64),
    account.iterations,
  );
  return constantTimeEqual(derived, base64ToBytes(account.passwordVerifierB64));
}

export async function deleteLocalAccountCascade(account: StoredLocalAccount, password: string): Promise<void> {
  const valid = await verifyLocalPassword(account, password);
  if (!valid) {
    throw new Error('密码不正确，未执行账户删除');
  }
  const db = await openVaultDb();
  try {
    const tx = db.transaction([STORE_ACCOUNTS, STORE_VAULTS, STORE_SYNC_META], 'readwrite');
    tx.objectStore(STORE_ACCOUNTS).delete(account.id);
    tx.objectStore(STORE_VAULTS).delete(account.id);
    tx.objectStore(STORE_SYNC_META).delete(account.id);
    await txDone(tx);
  } finally {
    db.close();
  }
  clearEphemeralSession();
  safeLog.info('local_account_deleted');
}

/**
 * Produces a client-side end-to-end encrypted envelope suitable for optional cloud backup.
 * The server stores only ciphertext and cannot inspect plaintext health logs.
 */
export async function buildEncryptedSyncEnvelope(
  data: UserHealthData,
  syncPassword: string,
  revision: number,
): Promise<EncryptedSyncEnvelope> {
  const salt = randomBytes(16);
  const key = await deriveKeyBytes(syncPassword, salt, KDF_ITERATIONS);
  const serialized = JSON.stringify(data);
  const encrypted = await encryptAesGcm(serialized, key);
  const checksumSha256 = await sha256Hex(serialized);
  return {
    schemaVersion: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: KDF_ITERATIONS,
    cipher: 'AES-256-GCM',
    saltB64: bytesToBase64(salt),
    ivB64: encrypted.ivB64,
    ciphertextB64: encrypted.ciphertextB64,
    revision: Math.max(1, revision),
    updatedAt: new Date().toISOString(),
    checksumSha256,
  };
}

export async function decryptSyncEnvelope(
  envelope: EncryptedSyncEnvelope,
  syncPassword: string,
  targetUserId: string,
): Promise<UserHealthData> {
  const key = await deriveKeyBytes(
    syncPassword,
    base64ToBytes(envelope.saltB64),
    envelope.iterations,
  );
  const plaintext = await decryptAesGcm(
    { ivB64: envelope.ivB64, ciphertextB64: envelope.ciphertextB64 },
    key,
  );
  const parsed = JSON.parse(plaintext) as UserHealthData;
  // Re-bind imported records strictly to the active local account ID
  return {
    schemaVersion: 1,
    periods: (parsed.periods ?? []).map((p) => ({ ...p, userId: targetUserId })),
    dailyLogs: (parsed.dailyLogs ?? []).map((l) => ({ ...l, userId: targetUserId })),
    customSymptomLibrary: Array.isArray(parsed.customSymptomLibrary)
      ? parsed.customSymptomLibrary.slice(0, 50)
      : [],
    updatedAt: parsed.updatedAt ?? new Date().toISOString(),
  };
}
