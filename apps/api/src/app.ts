import http from 'node:http';
import {
  FEATURE_CATALOG,
  IS_FREE_PRODUCT,
  type EncryptedSyncEnvelope,
} from '@periodpal/core';
import type { AppConfig } from './config.js';
import { decryptAtRest, encryptAtRest } from './crypto.js';
import type { PeriodPalRepository } from './db/repositories.js';
import { AuthService } from './auth.js';
import { applyCors, HttpError, readJsonBody, sendJson } from './httpUtils.js';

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

/**
 * Normalizes route path for safe privacy-preserving logging (never logs query strings or payloads).
 */
function normalizeRouteForLog(pathname: string): string {
  const known = new Set([
    '/api/health',
    '/api/features',
    '/api/auth/register',
    '/api/auth/login',
    '/api/auth/logout',
    '/api/auth/me',
    '/api/auth/account',
    '/api/consent/sync',
    '/api/sync/snapshot',
    '/api/sync/data',
  ]);
  return known.has(pathname) ? pathname : '/api/*';
}

export interface ApiServerOptions {
  config: AppConfig;
  repo: PeriodPalRepository;
  enableRequestLog?: boolean;
}

export function createApiServer(options: ApiServerOptions): http.Server {
  const { config, repo } = options;
  const authService = new AuthService(repo, config);
  const enableRequestLog = options.enableRequestLog ?? true;

  return http.createServer(async (req, res) => {
    const startMs = Date.now();
    const method = req.method ?? 'GET';
    const rawUrl = req.url ?? '/';
    const pathname = rawUrl.split('?')[0] ?? '/';

    const writeLog = (status: number) => {
      if (!enableRequestLog) return;
      // Privacy invariant: NEVER log request body, headers, tokens, emails, or health records.
      const duration = Date.now() - startMs;
      process.stdout.write(
        `[${new Date().toISOString()}] ${method} ${normalizeRouteForLog(pathname)} -> ${status} (${duration}ms)\n`,
      );
    };

    try {
      applyCors(req, res, config.allowedOrigins, config.isProduction);
      if (method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        writeLog(204);
        return;
      }

      if (pathname === '/api/health' && method === 'GET') {
        sendJson(res, 200, {
          status: 'ok',
          service: 'periodpal-api',
          version: '0.1.0',
          storage: 'sqlite',
          encryptionAtRest: 'aes-256-gcm',
          endToEndClientEncryptionSupported: true,
          freeProduct: IS_FREE_PRODUCT,
        });
        writeLog(200);
        return;
      }

      if (pathname === '/api/features' && method === 'GET') {
        sendJson(res, 200, {
          freeProduct: IS_FREE_PRODUCT,
          features: FEATURE_CATALOG,
        });
        writeLog(200);
        return;
      }

      if (pathname === '/api/auth/register' && method === 'POST') {
        const body = await readJsonBody<{
          email?: string;
          password?: string;
          displayName?: string;
        }>(req);
        const result = await authService.register({
          email: body.email ?? '',
          password: body.password ?? '',
          displayName: body.displayName ?? '',
        });
        sendJson(res, 201, result);
        writeLog(201);
        return;
      }

      if (pathname === '/api/auth/login' && method === 'POST') {
        const body = await readJsonBody<{ email?: string; password?: string }>(req);
        const remoteIp = req.socket.remoteAddress ?? 'unknown';
        const result = await authService.login(
          { email: body.email ?? '', password: body.password ?? '' },
          remoteIp,
        );
        sendJson(res, 200, result);
        writeLog(200);
        return;
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        const auth = authService.requireAuth(req);
        authService.logout(auth.tokenHash);
        sendJson(res, 200, { ok: true });
        writeLog(200);
        return;
      }

      if (pathname === '/api/auth/me' && method === 'GET') {
        const auth = authService.requireAuth(req);
        sendJson(res, 200, {
          user: auth.user,
          syncConsent: auth.syncConsent,
        });
        writeLog(200);
        return;
      }

      if (pathname === '/api/auth/account' && method === 'DELETE') {
        const auth = authService.requireAuth(req);
        const body = await readJsonBody<{ password?: string }>(req);
        await authService.deleteAccount(auth, body.password ?? '');
        sendJson(res, 200, { deleted: true });
        writeLog(200);
        return;
      }

      if (pathname === '/api/consent/sync' && method === 'GET') {
        const auth = authService.requireAuth(req);
        sendJson(res, 200, { syncConsent: auth.syncConsent });
        writeLog(200);
        return;
      }

      if (pathname === '/api/consent/sync' && method === 'PUT') {
        const auth = authService.requireAuth(req);
        const body = await readJsonBody<{
          enabled?: boolean;
          acceptedTerms?: boolean;
          consentVersion?: string;
          deleteRemoteData?: boolean;
        }>(req);

        const nowIso = new Date().toISOString();
        if (body.enabled === true) {
          if (body.acceptedTerms !== true) {
            throw new HttpError(
              400,
              'CONSENT_TERMS_REQUIRED',
              '开启云端同步前必须明确勾选并同意隐私与同步授权条款',
            );
          }
          const updated = {
            userId: auth.user.id,
            enabled: true,
            consentVersion: body.consentVersion ?? config.consentVersion,
            consentedAt: nowIso,
            revokedAt: null,
            updatedAt: nowIso,
          };
          repo.upsertSyncConsent(updated, false);
          sendJson(res, 200, { syncConsent: updated });
          writeLog(200);
          return;
        }

        const revoked = {
          userId: auth.user.id,
          enabled: false,
          consentVersion: auth.syncConsent.consentVersion,
          consentedAt: auth.syncConsent.consentedAt,
          revokedAt: nowIso,
          updatedAt: nowIso,
        };
        repo.upsertSyncConsent(revoked, body.deleteRemoteData === true);
        sendJson(res, 200, { syncConsent: revoked, remoteDataDeleted: body.deleteRemoteData === true });
        writeLog(200);
        return;
      }

      if (pathname === '/api/sync/snapshot' && method === 'GET') {
        const auth = authService.requireAuth(req);
        if (!auth.syncConsent.enabled) {
          throw new HttpError(
            403,
            'SYNC_CONSENT_REQUIRED',
            '您尚未开启云端同步授权，服务端拒绝读取或保存健康快照',
          );
        }
        const stored = repo.getEncryptedSnapshot(auth.user.id);
        if (!stored) {
          sendJson(res, 200, { snapshot: null });
          writeLog(200);
          return;
        }
        const envelopeJson = decryptAtRest(
          {
            ciphertextB64: stored.serverCiphertextB64,
            ivB64: stored.serverIvB64,
            tagB64: stored.serverTagB64,
          },
          config.encryptionKey,
        );
        const envelope = JSON.parse(envelopeJson) as EncryptedSyncEnvelope;
        sendJson(res, 200, { snapshot: envelope });
        writeLog(200);
        return;
      }

      if (pathname === '/api/sync/snapshot' && method === 'PUT') {
        const auth = authService.requireAuth(req);
        if (!auth.syncConsent.enabled) {
          throw new HttpError(
            403,
            'SYNC_CONSENT_REQUIRED',
            '您尚未开启云端同步授权，服务端拒绝保存健康快照',
          );
        }
        const body = await readJsonBody<{ envelope?: unknown; baseRevision?: number }>(req);
        if (!isValidEnvelope(body.envelope)) {
          throw new HttpError(
            400,
            'INVALID_ENVELOPE',
            '同步载荷必须是有效的端到端加密信封（AES-256-GCM）',
          );
        }
        const existing = repo.getEncryptedSnapshot(auth.user.id);
        if (
          existing &&
          typeof body.baseRevision === 'number' &&
          body.baseRevision !== existing.revision
        ) {
          sendJson(res, 409, {
            code: 'REVISION_CONFLICT',
            message: '云端已有更新版本，请先拉取合并后再上传',
            serverRevision: existing.revision,
            serverUpdatedAt: existing.updatedAt,
          });
          writeLog(409);
          return;
        }

        const nextRevision = (existing?.revision ?? 0) + 1;
        const storedEnvelope: EncryptedSyncEnvelope = {
          ...body.envelope,
          revision: nextRevision,
          updatedAt: new Date().toISOString(),
        };
        const wrapped = encryptAtRest(JSON.stringify(storedEnvelope), config.encryptionKey);
        repo.upsertEncryptedSnapshot({
          userId: auth.user.id,
          revision: nextRevision,
          clientChecksum: storedEnvelope.checksumSha256,
          serverCiphertextB64: wrapped.ciphertextB64,
          serverIvB64: wrapped.ivB64,
          serverTagB64: wrapped.tagB64,
          updatedAt: storedEnvelope.updatedAt,
        });
        sendJson(res, 200, {
          ok: true,
          revision: nextRevision,
          updatedAt: storedEnvelope.updatedAt,
        });
        writeLog(200);
        return;
      }

      if (pathname === '/api/sync/data' && method === 'DELETE') {
        const auth = authService.requireAuth(req);
        const deleted = repo.deleteEncryptedSnapshot(auth.user.id);
        sendJson(res, 200, { deleted });
        writeLog(200);
        return;
      }

      sendJson(res, 404, { code: 'NOT_FOUND', message: '接口不存在' });
      writeLog(404);
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.statusCode, { code: err.code, message: err.message });
        writeLog(err.statusCode);
        return;
      }
      process.stderr.write('[periodpal-api] Internal server error (redacted)\n');
      sendJson(res, 500, { code: 'INTERNAL_ERROR', message: '服务暂不可用，请稍后重试' });
      writeLog(500);
    }
  });
}
