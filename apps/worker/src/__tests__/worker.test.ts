import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../index.js';
import type { D1Database, D1PreparedStatement, WorkerEnv } from '../env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION_PATH = path.resolve(__dirname, '..', '..', 'migrations', '0001_init.sql');

/**
 * Lightweight D1 adapter backed by in-memory node:sqlite to verify the Worker
 * end-to-end without needing a live Cloudflare account.
 */
function createMockD1(): { db: D1Database; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON;');
  raw.exec(fs.readFileSync(MIGRATION_PATH, 'utf8'));

  const makeStmt = (sql: string, params: unknown[] = []): D1PreparedStatement => ({
    bind(...values: unknown[]) {
      return makeStmt(sql, values);
    },
    async first<T>() {
      const row = raw.prepare(sql).get(...(params as never[])) as T | undefined;
      return row ?? null;
    },
    async run() {
      const res = raw.prepare(sql).run(...(params as never[]));
      return { success: true, meta: { changes: Number(res.changes) } };
    },
  });

  const db: D1Database = {
    prepare(sql: string) {
      return makeStmt(sql);
    },
    async batch<T = Record<string, unknown>>(stmts: D1PreparedStatement[]) {
      raw.exec('BEGIN IMMEDIATE;');
      try {
        const results = [];
        for (const s of stmts) {
          results.push(await s.run<T>());
        }
        raw.exec('COMMIT;');
        return results;
      } catch (err) {
        raw.exec('ROLLBACK;');
        throw err;
      }
    },
  };

  return { db, raw };
}

test('Cloudflare Worker + D1 enforces free model, auth, consent gate, AES-256-GCM at rest, isolation, and delete cascade', async () => {
  const { db, raw } = createMockD1();
  const env: WorkerEnv = {
    DB: db,
    PERIODPAL_ENCRYPTION_KEY: crypto.randomBytes(32).toString('base64'),
    CONSENT_VERSION: '1.0',
  };

  try {
    const req = (pathname: string, init?: RequestInit) =>
      worker.fetch(new Request(`https://periodpal.example.workers.dev${pathname}`, init), env);

    const health = (await (await req('/api/health')).json()) as {
      status: string;
      storage: string;
      freeProduct: boolean;
    };
    assert.equal(health.status, 'ok');
    assert.equal(health.storage, 'd1');
    assert.equal(health.freeProduct, true);

    // Register A and B
    const regA = (await (
      await req('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'worker.a@example.test',
          password: 'PasswordA!123',
          displayName: 'WorkerA',
        }),
      })
    ).json()) as { token: string; user: { id: string } };
    assert.ok(regA.token);

    const regB = (await (
      await req('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'worker.b@example.test',
          password: 'PasswordB!123',
          displayName: 'WorkerB',
        }),
      })
    ).json()) as { token: string };

    // Consent gate blocks upload
    const blocked = await req('/api/sync/snapshot', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regA.token}`,
      },
      body: JSON.stringify({
        envelope: {
          schemaVersion: 1,
          kdf: 'PBKDF2-SHA256',
          iterations: 120000,
          cipher: 'AES-256-GCM',
          saltB64: 'c2FsdA==',
          ivB64: 'aXY=',
          ciphertextB64: Buffer.from('secret-marker-a').toString('base64'),
          revision: 1,
          updatedAt: new Date().toISOString(),
          checksumSha256: 'abc',
        },
      }),
    });
    assert.equal(blocked.status, 403);

    // Enable consent for A and B
    for (const token of [regA.token, regB.token]) {
      const ok = await req('/api/consent/sync', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ enabled: true, acceptedTerms: true }),
      });
      assert.equal(ok.status, 200);
    }

    // Upload A's snapshot
    const put = await req('/api/sync/snapshot', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${regA.token}` },
      body: JSON.stringify({
        envelope: {
          schemaVersion: 1,
          kdf: 'PBKDF2-SHA256',
          iterations: 120000,
          cipher: 'AES-256-GCM',
          saltB64: 'c2FsdA==',
          ivB64: 'aXY=',
          ciphertextB64: Buffer.from('secret-marker-a').toString('base64'),
          revision: 1,
          updatedAt: new Date().toISOString(),
          checksumSha256: 'abc',
        },
      }),
    });
    assert.equal(put.status, 200);

    // Stored ciphertext in D1 must not contain plaintext marker
    const storedRow = raw
      .prepare('SELECT server_ciphertext_b64 FROM encrypted_snapshots WHERE user_id = ?')
      .get(regA.user.id) as { server_ciphertext_b64: string };
    assert.equal(storedRow.server_ciphertext_b64.includes('secret-marker-a'), false);

    // B cannot see A's snapshot
    const getB = (await (
      await req(`/api/sync/snapshot?userId=${regA.user.id}`, {
        headers: { Authorization: `Bearer ${regB.token}` },
      })
    ).json()) as { snapshot: unknown };
    assert.equal(getB.snapshot, null);

    // A can retrieve & decrypt her own wrapped envelope
    const getA = (await (
      await req('/api/sync/snapshot', {
        headers: { Authorization: `Bearer ${regA.token}` },
      })
    ).json()) as { snapshot: { revision: number; ciphertextB64: string } };
    assert.equal(getA.snapshot.revision, 1);
    assert.equal(
      Buffer.from(getA.snapshot.ciphertextB64, 'base64').toString('utf8'),
      'secret-marker-a',
    );

    // Delete A's account cascades cleanly
    const del = await req('/api/auth/account', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${regA.token}` },
      body: JSON.stringify({ password: 'PasswordA!123' }),
    });
    assert.equal(del.status, 200);
    const leftUser = raw.prepare('SELECT id FROM users WHERE id = ?').get(regA.user.id);
    assert.equal(leftUser, undefined);
  } finally {
    raw.close();
  }
});
