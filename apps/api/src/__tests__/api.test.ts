import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { createApiServer } from '../app.js';
import { loadConfig } from '../config.js';
import { SqlitePeriodPalRepository } from '../db/sqliteStore.js';

async function startTestServer() {
  const repo = new SqlitePeriodPalRepository(':memory:');
  const config = loadConfig({
    dbPath: ':memory:',
    encryptionKey: crypto.randomBytes(32),
    isProduction: false,
  });
  const server = createApiServer({ config, repo, enableRequestLog: false });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    repo,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          repo.close();
          resolve();
        });
      }),
  };
}

function makeFakeEnvelope(revision: number, marker: string) {
  return {
    schemaVersion: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: 120000,
    cipher: 'AES-256-GCM',
    saltB64: Buffer.from('synthetic-salt-1').toString('base64'),
    ivB64: Buffer.from('synthetic-iv').toString('base64'),
    ciphertextB64: Buffer.from(`encrypted:${marker}`).toString('base64'),
    revision,
    updatedAt: new Date().toISOString(),
    checksumSha256: crypto.createHash('sha256').update(marker).digest('hex'),
  };
}

test('API enforces auth, consent gate, encryption at rest, cross-user isolation, free model, and account deletion', async () => {
  const srv = await startTestServer();
  try {
    // Health & free product indicator
    const health = (await fetch(`${srv.baseUrl}/api/health`).then((r) => r.json())) as {
      status: string;
      freeProduct: boolean;
    };
    assert.equal(health.status, 'ok');
    assert.equal(health.freeProduct, true);

    // Features endpoint confirms no paid tiers
    const featuresRes = (await fetch(`${srv.baseUrl}/api/features`).then((r) => r.json())) as {
      freeProduct: boolean;
      features: Array<{ key: string }>;
    };
    assert.equal(featuresRes.freeProduct, true);
    assert.ok(featuresRes.features.length > 0);

    // Register User A & User B (synthetic test identities)
    const regA = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'alice.synthetic@example.test',
        password: 'PasswordA!123',
        displayName: 'Alice',
      }),
    });
    assert.equal(regA.status, 201);
    const dataA = (await regA.json()) as { token: string; user: { id: string } };

    const regB = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'bob.synthetic@example.test',
        password: 'PasswordB!123',
        displayName: 'Bob',
      }),
    });
    assert.equal(regB.status, 201);
    const dataB = (await regB.json()) as { token: string; user: { id: string } };

    // Duplicate email rejected
    const dup = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'alice.synthetic@example.test',
        password: 'PasswordA!123',
        displayName: 'Alice2',
      }),
    });
    assert.equal(dup.status, 409);

    // Unauthenticated sync rejected
    const unauth = await fetch(`${srv.baseUrl}/api/sync/snapshot`);
    assert.equal(unauth.status, 401);

    // Sync rejected before explicit consent
    const preConsent = await fetch(`${srv.baseUrl}/api/sync/snapshot`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${dataA.token}`,
      },
      body: JSON.stringify({ envelope: makeFakeEnvelope(1, 'alice-secret') }),
    });
    assert.equal(preConsent.status, 403);

    // Consent requires acceptedTerms === true
    const badConsent = await fetch(`${srv.baseUrl}/api/consent/sync`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${dataA.token}`,
      },
      body: JSON.stringify({ enabled: true, acceptedTerms: false }),
    });
    assert.equal(badConsent.status, 400);

    // Enable consent for A and B
    for (const token of [dataA.token, dataB.token]) {
      const okConsent = await fetch(`${srv.baseUrl}/api/consent/sync`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ enabled: true, acceptedTerms: true }),
      });
      assert.equal(okConsent.status, 200);
    }

    // Upload A's encrypted snapshot
    const putA = await fetch(`${srv.baseUrl}/api/sync/snapshot`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${dataA.token}`,
      },
      body: JSON.stringify({ envelope: makeFakeEnvelope(1, 'alice-only') }),
    });
    assert.equal(putA.status, 200);

    // Verify stored ciphertext at rest in SQLite does NOT contain plaintext envelope text
    const rawRow = srv.repo.getEncryptedSnapshot(dataA.user.id);
    assert.ok(rawRow);
    assert.equal(rawRow.serverCiphertextB64.includes('alice-only'), false);

    // Cross-user isolation: B cannot see A's snapshot even when passing ?userId=A
    const getB = (await fetch(`${srv.baseUrl}/api/sync/snapshot?userId=${dataA.user.id}`, {
      headers: { Authorization: `Bearer ${dataB.token}` },
    }).then((r) => r.json())) as { snapshot: unknown };
    assert.equal(getB.snapshot, null);

    // A retrieves her own snapshot
    const getA = (await fetch(`${srv.baseUrl}/api/sync/snapshot`, {
      headers: { Authorization: `Bearer ${dataA.token}` },
    }).then((r) => r.json())) as { snapshot: { revision: number } };
    assert.equal(getA.snapshot.revision, 1);

    // Optimistic concurrency conflict check
    const conflict = await fetch(`${srv.baseUrl}/api/sync/snapshot`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${dataA.token}`,
      },
      body: JSON.stringify({
        baseRevision: 99,
        envelope: makeFakeEnvelope(2, 'stale-write'),
      }),
    });
    assert.equal(conflict.status, 409);

    // Billing/checkout routes do not exist in free product model
    const billingRemoved = await fetch(`${srv.baseUrl}/api/billing/checkout-preview`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${dataA.token}`,
      },
      body: JSON.stringify({ billingCycle: 'yearly' }),
    });
    assert.equal(billingRemoved.status, 404);

    // Wrong password cannot delete A's account
    const badDelete = await fetch(`${srv.baseUrl}/api/auth/account`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${dataA.token}`,
      },
      body: JSON.stringify({ password: 'WrongPassword' }),
    });
    assert.equal(badDelete.status, 403);

    // Delete A's account with right password cascades cleanly
    const delA = await fetch(`${srv.baseUrl}/api/auth/account`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${dataA.token}`,
      },
      body: JSON.stringify({ password: 'PasswordA!123' }),
    });
    assert.equal(delA.status, 200);
    assert.equal(srv.repo.findUserById(dataA.user.id), null);
    assert.equal(srv.repo.getEncryptedSnapshot(dataA.user.id), null);

    // Token invalidated after delete
    const meAfterDel = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${dataA.token}` },
    });
    assert.equal(meAfterDel.status, 401);

    // B's account remains untouched
    const meB = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${dataB.token}` },
    });
    assert.equal(meB.status, 200);
  } finally {
    await srv.close();
  }
});
