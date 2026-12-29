import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import type { SyncConsentRecord } from '@periodpal/core';
import type {
  PeriodPalRepository,
  StoredEncryptedSnapshot,
  StoredSessionRecord,
  StoredUserRecord,
} from './repositories.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

export class SqlitePeriodPalRepository implements PeriodPalRepository {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
    this.db.exec(schemaSql);
  }

  private runInTransaction(fn: () => void): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      fn();
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  createUserWithDefaults(user: StoredUserRecord, consent: SyncConsentRecord): void {
    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO users (id, email, display_name, password_hash, password_salt, role, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          user.id,
          user.email,
          user.displayName,
          user.passwordHash,
          user.passwordSalt,
          user.role,
          user.createdAt,
          user.updatedAt,
        );

      this.db
        .prepare(
          `INSERT INTO sync_consents (user_id, enabled, consent_version, consented_at, revoked_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          consent.userId,
          consent.enabled ? 1 : 0,
          consent.consentVersion,
          consent.consentedAt,
          consent.revokedAt,
          consent.updatedAt,
        );
    });
  }

  private mapUser(row: Record<string, unknown> | undefined): StoredUserRecord | null {
    if (!row) return null;
    return {
      id: String(row.id),
      email: String(row.email),
      displayName: String(row.display_name),
      passwordHash: String(row.password_hash),
      passwordSalt: String(row.password_salt),
      role: row.role === 'admin' ? 'admin' : 'user',
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  findUserByEmail(email: string): StoredUserRecord | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE email = ? LIMIT 1')
      .get(email.trim().toLowerCase()) as Record<string, unknown> | undefined;
    return this.mapUser(row);
  }

  findUserById(userId: string): StoredUserRecord | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .get(userId) as Record<string, unknown> | undefined;
    return this.mapUser(row);
  }

  deleteUserCascade(userId: string): boolean {
    let deleted = false;
    this.runInTransaction(() => {
      // Explicit deletes plus ON DELETE CASCADE for defense in depth
      this.db.prepare('DELETE FROM encrypted_snapshots WHERE user_id = ?').run(userId);
      this.db.prepare('DELETE FROM sync_consents WHERE user_id = ?').run(userId);
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
      const result = this.db.prepare('DELETE FROM users WHERE id = ?').run(userId);
      deleted = Number(result.changes) > 0;
    });
    return deleted;
  }

  createSession(session: StoredSessionRecord): void {
    this.db
      .prepare(
        `INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(session.tokenHash, session.userId, session.createdAt, session.expiresAt);
  }

  findSessionByTokenHash(tokenHash: string): StoredSessionRecord | null {
    const row = this.db
      .prepare('SELECT * FROM sessions WHERE token_hash = ? LIMIT 1')
      .get(tokenHash) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      tokenHash: String(row.token_hash),
      userId: String(row.user_id),
      createdAt: String(row.created_at),
      expiresAt: String(row.expires_at),
    };
  }

  deleteSessionByTokenHash(tokenHash: string): void {
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  deleteExpiredSessions(nowIso: string): void {
    this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso);
  }

  getSyncConsent(userId: string): SyncConsentRecord | null {
    const row = this.db
      .prepare('SELECT * FROM sync_consents WHERE user_id = ? LIMIT 1')
      .get(userId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      userId: String(row.user_id),
      enabled: Number(row.enabled) === 1,
      consentVersion: String(row.consent_version),
      consentedAt: row.consented_at ? String(row.consented_at) : null,
      revokedAt: row.revoked_at ? String(row.revoked_at) : null,
      updatedAt: String(row.updated_at),
    };
  }

  upsertSyncConsent(consent: SyncConsentRecord, deleteSnapshotOnRevoke: boolean): void {
    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO sync_consents (user_id, enabled, consent_version, consented_at, revoked_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             enabled = excluded.enabled,
             consent_version = excluded.consent_version,
             consented_at = excluded.consented_at,
             revoked_at = excluded.revoked_at,
             updated_at = excluded.updated_at`,
        )
        .run(
          consent.userId,
          consent.enabled ? 1 : 0,
          consent.consentVersion,
          consent.consentedAt,
          consent.revokedAt,
          consent.updatedAt,
        );
      if (!consent.enabled && deleteSnapshotOnRevoke) {
        this.db.prepare('DELETE FROM encrypted_snapshots WHERE user_id = ?').run(consent.userId);
      }
    });
  }

  getEncryptedSnapshot(userId: string): StoredEncryptedSnapshot | null {
    const row = this.db
      .prepare('SELECT * FROM encrypted_snapshots WHERE user_id = ? LIMIT 1')
      .get(userId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      userId: String(row.user_id),
      revision: Number(row.revision),
      clientChecksum: String(row.client_checksum),
      serverCiphertextB64: String(row.server_ciphertext_b64),
      serverIvB64: String(row.server_iv_b64),
      serverTagB64: String(row.server_tag_b64),
      updatedAt: String(row.updated_at),
    };
  }

  upsertEncryptedSnapshot(snapshot: StoredEncryptedSnapshot): void {
    this.db
      .prepare(
        `INSERT INTO encrypted_snapshots (
           user_id, revision, client_checksum, server_ciphertext_b64, server_iv_b64, server_tag_b64, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           revision = excluded.revision,
           client_checksum = excluded.client_checksum,
           server_ciphertext_b64 = excluded.server_ciphertext_b64,
           server_iv_b64 = excluded.server_iv_b64,
           server_tag_b64 = excluded.server_tag_b64,
           updated_at = excluded.updated_at`,
      )
      .run(
        snapshot.userId,
        snapshot.revision,
        snapshot.clientChecksum,
        snapshot.serverCiphertextB64,
        snapshot.serverIvB64,
        snapshot.serverTagB64,
        snapshot.updatedAt,
      );
  }

  deleteEncryptedSnapshot(userId: string): boolean {
    const result = this.db
      .prepare('DELETE FROM encrypted_snapshots WHERE user_id = ?')
      .run(userId);
    return Number(result.changes) > 0;
  }

  close(): void {
    this.db.close();
  }
}
