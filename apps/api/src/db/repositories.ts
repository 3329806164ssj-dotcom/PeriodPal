import type { SyncConsentRecord, UserProfile } from '@periodpal/core';

export interface StoredUserRecord extends UserProfile {
  passwordHash: string;
  passwordSalt: string;
  updatedAt: string;
}

export interface StoredSessionRecord {
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export interface StoredEncryptedSnapshot {
  userId: string;
  revision: number;
  clientChecksum: string;
  serverCiphertextB64: string;
  serverIvB64: string;
  serverTagB64: string;
  updatedAt: string;
}

/**
 * Storage repository interfaces designed for clean migration from SQLite
 * to PostgreSQL / Supabase / MySQL in Phase 2 without changing route logic.
 */
export interface PeriodPalRepository {
  createUserWithDefaults(user: StoredUserRecord, consent: SyncConsentRecord): void;
  findUserByEmail(email: string): StoredUserRecord | null;
  findUserById(userId: string): StoredUserRecord | null;
  deleteUserCascade(userId: string): boolean;

  createSession(session: StoredSessionRecord): void;
  findSessionByTokenHash(tokenHash: string): StoredSessionRecord | null;
  deleteSessionByTokenHash(tokenHash: string): void;
  deleteExpiredSessions(nowIso: string): void;

  getSyncConsent(userId: string): SyncConsentRecord | null;
  upsertSyncConsent(consent: SyncConsentRecord, deleteSnapshotOnRevoke: boolean): void;

  getEncryptedSnapshot(userId: string): StoredEncryptedSnapshot | null;
  upsertEncryptedSnapshot(snapshot: StoredEncryptedSnapshot): void;
  deleteEncryptedSnapshot(userId: string): boolean;

  close(): void;
}
