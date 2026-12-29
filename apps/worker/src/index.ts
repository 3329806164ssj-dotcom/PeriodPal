import {
  FEATURE_CATALOG,
  IS_FREE_PRODUCT,
  validateDisplayName,
  validateEmail,
  validatePassword,
  type EncryptedSyncEnvelope,
  type SyncConsentRecord,
  type UserProfile,
} from '@periodpal/core';
import {
  decryptAtRest,
  encryptAtRest,
  generateSessionToken,
  hashPasswordPbkdf2,
  hashSessionToken,
  verifyPasswordPbkdf2,
} from './crypto.js';
import type { WorkerEnv } from './env.js';

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function buildCorsHeaders(request: Request, env: WorkerEnv): Record<string, string> {
  const origin = request.headers.get('Origin');
  if (!origin) return {};
  const allowList = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (allowList.includes(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      Vary: 'Origin',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Max-Age': '600',
    };
  }
  return {};
}

function jsonResponse(
  status: number,
  body: unknown,
  corsHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      ...corsHeaders,
    },
  });
}

async function readJsonBody<T = Record<string, unknown>>(request: Request): Promise<T> {
  const lenHeader = request.headers.get('Content-Length');
  if (lenHeader && Number(lenHeader) > MAX_BODY_BYTES) {
    throw new HttpError(413, 'PAYLOAD_TOO_LARGE', '请求体过大，已拒绝处理');
  }
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new HttpError(413, 'PAYLOAD_TOO_LARGE', '请求体过大，已拒绝处理');
  }
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError(400, 'INVALID_JSON', '无效的 JSON 请求格式');
  }
}

function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get('Authorization');
  if (!auth) return null;
  const match = /^Bearer\s+([A-Za-z0-9\-_]+)$/.exec(auth.trim());
  return match ? (match[1] ?? null) : null;
}

function isValidEnvelope(input: unknown): input is EncryptedSyncEnvelope {
  if (!input || typeof input !== 'object') return false;
  const e = input as Record<string, unknown>;
  return (
    e.schemaVersion === 1 &&
    e.kdf === 'PBKDF2-SHA256' &&
    e.cipher === 'AES-256-GCM' &&
    typeof e.iterations === 'number' &&
    e.iterations >= 50_000 &&
    typeof e.saltB64 === 'string' &&
    e.saltB64.length > 0 &&
    typeof e.ivB64 === 'string' &&
    e.ivB64.length > 0 &&
    typeof e.ciphertextB64 === 'string' &&
    e.ciphertextB64.length > 0 &&
    typeof e.revision === 'number' &&
    Number.isInteger(e.revision) &&
    e.revision >= 1 &&
    typeof e.updatedAt === 'string' &&
    typeof e.checksumSha256 === 'string'
  );
}

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  password_salt: string;
  role: string;
  created_at: string;
  updated_at: string;
}

interface SessionRow {
  token_hash: string;
  user_id: string;
  expires_at: string;
}

interface ConsentRow {
  user_id: string;
  enabled: number;
  consent_version: string;
  consented_at: string | null;
  revoked_at: string | null;
  updated_at: string;
}

interface SnapshotRow {
  user_id: string;
  revision: number;
  client_checksum: string;
  server_ciphertext_b64: string;
  server_iv_b64: string;
  server_tag_b64: string;
  updated_at: string;
}

function mapUserProfile(row: UserRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    createdAt: row.created_at,
    role: row.role === 'admin' ? 'admin' : 'user',
  };
}

function mapConsent(row: ConsentRow | null, userId: string, defaultVersion: string): SyncConsentRecord {
  if (!row) {
    return {
      userId,
      enabled: false,
      consentVersion: defaultVersion,
      consentedAt: null,
      revokedAt: null,
      updatedAt: new Date().toISOString(),
    };
  }
  return {
    userId: row.user_id,
    enabled: Number(row.enabled) === 1,
    consentVersion: row.consent_version,
    consentedAt: row.consented_at,
    revokedAt: row.revoked_at,
    updatedAt: row.updated_at,
  };
}

async function requireAuth(request: Request, env: WorkerEnv) {
  const token = extractBearerToken(request);
  if (!token) {
    throw new HttpError(401, 'UNAUTHORIZED', '请先登录后再访问此资源');
  }
  const tokenHash = await hashSessionToken(token);
  const session = await env.DB.prepare(
    'SELECT token_hash, user_id, expires_at FROM sessions WHERE token_hash = ? LIMIT 1',
  )
    .bind(tokenHash)
    .first<SessionRow>();

  if (!session) {
    throw new HttpError(401, 'UNAUTHORIZED', '登录状态无效或已退出');
  }
  if (Date.parse(session.expires_at) <= Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    throw new HttpError(401, 'SESSION_EXPIRED', '登录已过期，请重新登录');
  }
  const userRow = await env.DB.prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
    .bind(session.user_id)
    .first<UserRow>();
  if (!userRow) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    throw new HttpError(401, 'UNAUTHORIZED', '账户不存在');
  }
  const consentRow = await env.DB.prepare('SELECT * FROM sync_consents WHERE user_id = ? LIMIT 1')
    .bind(userRow.id)
    .first<ConsentRow>();
  return {
    user: mapUserProfile(userRow),
    userRow,
    tokenHash,
    syncConsent: mapConsent(consentRow, userRow.id, env.CONSENT_VERSION ?? '1.0'),
  };
}

async function issueSession(env: WorkerEnv, userId: string): Promise<{ token: string; expiresAt: string }> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const expiresAt = new Date(now + SESSION_TTL_MS).toISOString();
  const token = generateSessionToken();
  const tokenHash = await hashSessionToken(token);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(nowIso),
    env.DB.prepare(
      'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    ).bind(tokenHash, userId, nowIso, expiresAt),
  ]);
  return { token, expiresAt };
}

export async function handleApiRequest(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method;
  const cors = buildCorsHeaders(request, env);

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  try {
    const consentVersion = env.CONSENT_VERSION ?? '1.0';

    if (pathname === '/api/health' && method === 'GET') {
      return jsonResponse(
        200,
        {
          status: 'ok',
          service: 'periodpal-worker',
          version: '0.1.0',
          storage: 'd1',
          encryptionAtRest: 'aes-256-gcm',
          endToEndClientEncryptionSupported: true,
          freeProduct: IS_FREE_PRODUCT,
        },
        cors,
      );
    }

    if (pathname === '/api/features' && method === 'GET') {
      return jsonResponse(
        200,
        {
          freeProduct: IS_FREE_PRODUCT,
          features: FEATURE_CATALOG,
        },
        cors,
      );
    }

    if (pathname === '/api/auth/register' && method === 'POST') {
      const body = await readJsonBody<{
        email?: string;
        password?: string;
        displayName?: string;
      }>(request);
      const emailRes = validateEmail(body.email ?? '');
      if (!emailRes.ok) throw new HttpError(400, 'INVALID_EMAIL', emailRes.error);
      const nameRes = validateDisplayName(body.displayName ?? '');
      if (!nameRes.ok) throw new HttpError(400, 'INVALID_NAME', nameRes.error);
      const passRes = validatePassword(body.password ?? '');
      if (!passRes.ok) throw new HttpError(400, 'INVALID_PASSWORD', passRes.error);

      const exists = await env.DB.prepare('SELECT id FROM users WHERE email = ? LIMIT 1')
        .bind(emailRes.value)
        .first<{ id: string }>();
      if (exists) {
        throw new HttpError(409, 'EMAIL_EXISTS', '该邮箱已注册，请直接登录');
      }

      const nowIso = new Date().toISOString();
      const userId = `usr_${crypto.randomUUID()}`;
      const { hashB64, saltB64 } = await hashPasswordPbkdf2(passRes.value);
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO users (id, email, display_name, password_hash, password_salt, role, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'user', ?, ?)`,
        ).bind(userId, emailRes.value, nameRes.value, hashB64, saltB64, nowIso, nowIso),
        env.DB.prepare(
          `INSERT INTO sync_consents (user_id, enabled, consent_version, consented_at, revoked_at, updated_at)
           VALUES (?, 0, ?, NULL, NULL, ?)`,
        ).bind(userId, consentVersion, nowIso),
      ]);

      const session = await issueSession(env, userId);
      const user: UserProfile = {
        id: userId,
        email: emailRes.value,
        displayName: nameRes.value,
        createdAt: nowIso,
        role: 'user',
      };
      const syncConsent: SyncConsentRecord = {
        userId,
        enabled: false,
        consentVersion,
        consentedAt: null,
        revokedAt: null,
        updatedAt: nowIso,
      };
      return jsonResponse(201, { ...session, user, syncConsent }, cors);
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await readJsonBody<{ email?: string; password?: string }>(request);
      const emailRes = validateEmail(body.email ?? '');
      if (!emailRes.ok || !body.password) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', '邮箱或密码不正确');
      }
      const userRow = await env.DB.prepare('SELECT * FROM users WHERE email = ? LIMIT 1')
        .bind(emailRes.value)
        .first<UserRow>();
      if (!userRow) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', '邮箱或密码不正确');
      }
      const valid = await verifyPasswordPbkdf2(
        body.password,
        userRow.password_hash,
        userRow.password_salt,
      );
      if (!valid) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', '邮箱或密码不正确');
      }
      const session = await issueSession(env, userRow.id);
      const consentRow = await env.DB.prepare(
        'SELECT * FROM sync_consents WHERE user_id = ? LIMIT 1',
      )
        .bind(userRow.id)
        .first<ConsentRow>();
      return jsonResponse(
        200,
        {
          ...session,
          user: mapUserProfile(userRow),
          syncConsent: mapConsent(consentRow, userRow.id, consentVersion),
        },
        cors,
      );
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      const auth = await requireAuth(request, env);
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(auth.tokenHash).run();
      return jsonResponse(200, { ok: true }, cors);
    }

    if (pathname === '/api/auth/me' && method === 'GET') {
      const auth = await requireAuth(request, env);
      return jsonResponse(200, { user: auth.user, syncConsent: auth.syncConsent }, cors);
    }

    if (pathname === '/api/auth/account' && method === 'DELETE') {
      const auth = await requireAuth(request, env);
      const body = await readJsonBody<{ password?: string }>(request);
      const valid = await verifyPasswordPbkdf2(
        body.password ?? '',
        auth.userRow.password_hash,
        auth.userRow.password_salt,
      );
      if (!valid) {
        throw new HttpError(403, 'PASSWORD_MISMATCH', '密码不正确，未执行账户删除');
      }
      await env.DB.batch([
        env.DB.prepare('DELETE FROM encrypted_snapshots WHERE user_id = ?').bind(auth.user.id),
        env.DB.prepare('DELETE FROM sync_consents WHERE user_id = ?').bind(auth.user.id),
        env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(auth.user.id),
        env.DB.prepare('DELETE FROM users WHERE id = ?').bind(auth.user.id),
      ]);
      return jsonResponse(200, { deleted: true }, cors);
    }

    if (pathname === '/api/consent/sync' && method === 'GET') {
      const auth = await requireAuth(request, env);
      return jsonResponse(200, { syncConsent: auth.syncConsent }, cors);
    }

    if (pathname === '/api/consent/sync' && method === 'PUT') {
      const auth = await requireAuth(request, env);
      const body = await readJsonBody<{
        enabled?: boolean;
        acceptedTerms?: boolean;
        consentVersion?: string;
        deleteRemoteData?: boolean;
      }>(request);
      const nowIso = new Date().toISOString();

      if (body.enabled === true) {
        if (body.acceptedTerms !== true) {
          throw new HttpError(
            400,
            'CONSENT_TERMS_REQUIRED',
            '开启云端同步前必须明确勾选并同意隐私与同步授权条款',
          );
        }
        const ver = body.consentVersion ?? consentVersion;
        await env.DB.prepare(
          `INSERT INTO sync_consents (user_id, enabled, consent_version, consented_at, revoked_at, updated_at)
           VALUES (?, 1, ?, ?, NULL, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             enabled = 1,
             consent_version = excluded.consent_version,
             consented_at = excluded.consented_at,
             revoked_at = NULL,
             updated_at = excluded.updated_at`,
        )
          .bind(auth.user.id, ver, nowIso, nowIso)
          .run();

        const updated: SyncConsentRecord = {
          userId: auth.user.id,
          enabled: true,
          consentVersion: ver,
          consentedAt: nowIso,
          revokedAt: null,
          updatedAt: nowIso,
        };
        return jsonResponse(200, { syncConsent: updated }, cors);
      }

      const deleteRemote = body.deleteRemoteData === true;
      const stmts = [
        env.DB.prepare(
          `INSERT INTO sync_consents (user_id, enabled, consent_version, consented_at, revoked_at, updated_at)
           VALUES (?, 0, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             enabled = 0,
             revoked_at = excluded.revoked_at,
             updated_at = excluded.updated_at`,
        ).bind(
          auth.user.id,
          auth.syncConsent.consentVersion,
          auth.syncConsent.consentedAt,
          nowIso,
          nowIso,
        ),
      ];
      if (deleteRemote) {
        stmts.push(
          env.DB.prepare('DELETE FROM encrypted_snapshots WHERE user_id = ?').bind(auth.user.id),
        );
      }
      await env.DB.batch(stmts);
      const revoked: SyncConsentRecord = {
        userId: auth.user.id,
        enabled: false,
        consentVersion: auth.syncConsent.consentVersion,
        consentedAt: auth.syncConsent.consentedAt,
        revokedAt: nowIso,
        updatedAt: nowIso,
      };
      return jsonResponse(200, { syncConsent: revoked, remoteDataDeleted: deleteRemote }, cors);
    }

    if (pathname === '/api/sync/snapshot' && method === 'GET') {
      const auth = await requireAuth(request, env);
      if (!auth.syncConsent.enabled) {
        throw new HttpError(
          403,
          'SYNC_CONSENT_REQUIRED',
          '您尚未开启云端同步授权，服务端拒绝读取或保存健康快照',
        );
      }
      const stored = await env.DB.prepare(
        'SELECT * FROM encrypted_snapshots WHERE user_id = ? LIMIT 1',
      )
        .bind(auth.user.id)
        .first<SnapshotRow>();
      if (!stored) {
        return jsonResponse(200, { snapshot: null }, cors);
      }
      const envelopeJson = await decryptAtRest(
        {
          ciphertextB64: stored.server_ciphertext_b64,
          ivB64: stored.server_iv_b64,
          tagB64: stored.server_tag_b64,
        },
        env.PERIODPAL_ENCRYPTION_KEY,
      );
      return jsonResponse(200, { snapshot: JSON.parse(envelopeJson) }, cors);
    }

    if (pathname === '/api/sync/snapshot' && method === 'PUT') {
      const auth = await requireAuth(request, env);
      if (!auth.syncConsent.enabled) {
        throw new HttpError(
          403,
          'SYNC_CONSENT_REQUIRED',
          '您尚未开启云端同步授权，服务端拒绝保存健康快照',
        );
      }
      const body = await readJsonBody<{ envelope?: unknown; baseRevision?: number }>(request);
      if (!isValidEnvelope(body.envelope)) {
        throw new HttpError(
          400,
          'INVALID_ENVELOPE',
          '同步载荷必须是有效的端到端加密信封（AES-256-GCM）',
        );
      }
      const existing = await env.DB.prepare(
        'SELECT revision, updated_at FROM encrypted_snapshots WHERE user_id = ? LIMIT 1',
      )
        .bind(auth.user.id)
        .first<{ revision: number; updated_at: string }>();

      if (
        existing &&
        typeof body.baseRevision === 'number' &&
        body.baseRevision !== existing.revision
      ) {
        return jsonResponse(
          409,
          {
            code: 'REVISION_CONFLICT',
            message: '云端已有更新版本，请先拉取合并后再上传',
            serverRevision: existing.revision,
            serverUpdatedAt: existing.updated_at,
          },
          cors,
        );
      }

      const nextRevision = (existing?.revision ?? 0) + 1;
      const nowIso = new Date().toISOString();
      const storedEnvelope: EncryptedSyncEnvelope = {
        ...body.envelope,
        revision: nextRevision,
        updatedAt: nowIso,
      };
      const wrapped = await encryptAtRest(
        JSON.stringify(storedEnvelope),
        env.PERIODPAL_ENCRYPTION_KEY,
      );
      await env.DB.prepare(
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
        .bind(
          auth.user.id,
          nextRevision,
          storedEnvelope.checksumSha256,
          wrapped.ciphertextB64,
          wrapped.ivB64,
          wrapped.tagB64,
          nowIso,
        )
        .run();

      return jsonResponse(200, { ok: true, revision: nextRevision, updatedAt: nowIso }, cors);
    }

    if (pathname === '/api/sync/data' && method === 'DELETE') {
      const auth = await requireAuth(request, env);
      const res = await env.DB.prepare('DELETE FROM encrypted_snapshots WHERE user_id = ?')
        .bind(auth.user.id)
        .run();
      return jsonResponse(200, { deleted: (res.meta?.changes ?? 0) > 0 }, cors);
    }

    return jsonResponse(404, { code: 'NOT_FOUND', message: '接口不存在' }, cors);
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(err.statusCode, { code: err.code, message: err.message }, cors);
    }
    return jsonResponse(500, { code: 'INTERNAL_ERROR', message: '服务暂不可用，请稍后重试' }, cors);
  }
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return handleApiRequest(request, env);
    }
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('PeriodPal Worker API is running. Deploy static assets to serve the web UI.', {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  },
};
