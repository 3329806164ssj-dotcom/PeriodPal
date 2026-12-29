import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import {
  validateDisplayName,
  validateEmail,
  validatePassword,
  type SyncConsentRecord,
  type UserProfile,
} from '@periodpal/core';
import type { AppConfig } from './config.js';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from './crypto.js';
import type { PeriodPalRepository, StoredUserRecord } from './db/repositories.js';
import { extractBearerToken, HttpError } from './httpUtils.js';

export interface AuthContext {
  user: UserProfile;
  tokenHash: string;
  syncConsent: SyncConsentRecord;
}

export function toPublicProfile(user: StoredUserRecord): UserProfile {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    createdAt: user.createdAt,
    role: user.role,
  };
}

/**
 * Independent Auth & User Isolation Service.
 * Enforces strict per-user scoping and zero plaintext password/token persistence.
 */
export class AuthService {
  private readonly loginAttempts = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly repo: PeriodPalRepository,
    private readonly config: AppConfig,
  ) {}

  private checkRateLimit(bucketKey: string): void {
    const now = Date.now();
    const current = this.loginAttempts.get(bucketKey);
    if (!current || current.resetAt <= now) {
      this.loginAttempts.set(bucketKey, { count: 1, resetAt: now + 60_000 });
      return;
    }
    if (current.count >= 15) {
      throw new HttpError(429, 'TOO_MANY_ATTEMPTS', '尝试次数过多，请 1 分钟后再试');
    }
    current.count += 1;
  }

  async register(input: {
    email: string;
    password: string;
    displayName: string;
  }): Promise<{
    token: string;
    expiresAt: string;
    user: UserProfile;
    syncConsent: SyncConsentRecord;
  }> {
    const emailRes = validateEmail(input.email ?? '');
    if (!emailRes.ok) throw new HttpError(400, 'INVALID_EMAIL', emailRes.error);
    const nameRes = validateDisplayName(input.displayName ?? '');
    if (!nameRes.ok) throw new HttpError(400, 'INVALID_NAME', nameRes.error);
    const passRes = validatePassword(input.password ?? '');
    if (!passRes.ok) throw new HttpError(400, 'INVALID_PASSWORD', passRes.error);

    if (this.repo.findUserByEmail(emailRes.value)) {
      throw new HttpError(409, 'EMAIL_EXISTS', '该邮箱已注册，请直接登录');
    }

    const nowIso = new Date().toISOString();
    const userId = `usr_${crypto.randomUUID()}`;
    const { hashB64, saltB64 } = await hashPassword(passRes.value);

    const userRecord: StoredUserRecord = {
      id: userId,
      email: emailRes.value,
      displayName: nameRes.value,
      passwordHash: hashB64,
      passwordSalt: saltB64,
      role: 'user',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const syncConsent: SyncConsentRecord = {
      userId,
      enabled: false,
      consentVersion: this.config.consentVersion,
      consentedAt: null,
      revokedAt: null,
      updatedAt: nowIso,
    };

    this.repo.createUserWithDefaults(userRecord, syncConsent);
    const session = this.issueSession(userId);
    return {
      ...session,
      user: toPublicProfile(userRecord),
      syncConsent,
    };
  }

  async login(
    input: { email: string; password: string },
    remoteIp: string,
  ): Promise<{
    token: string;
    expiresAt: string;
    user: UserProfile;
    syncConsent: SyncConsentRecord;
  }> {
    this.checkRateLimit(`ip:${remoteIp}`);
    const emailRes = validateEmail(input.email ?? '');
    if (!emailRes.ok || !input.password) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', '邮箱或密码不正确');
    }
    this.checkRateLimit(`email:${emailRes.value}`);

    const userRecord = this.repo.findUserByEmail(emailRes.value);
    if (!userRecord) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', '邮箱或密码不正确');
    }
    const valid = await verifyPassword(
      input.password,
      userRecord.passwordHash,
      userRecord.passwordSalt,
    );
    if (!valid) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', '邮箱或密码不正确');
    }

    const session = this.issueSession(userRecord.id);
    const syncConsent =
      this.repo.getSyncConsent(userRecord.id) ?? {
        userId: userRecord.id,
        enabled: false,
        consentVersion: this.config.consentVersion,
        consentedAt: null,
        revokedAt: null,
        updatedAt: new Date().toISOString(),
      };
    return {
      ...session,
      user: toPublicProfile(userRecord),
      syncConsent,
    };
  }

  private issueSession(userId: string): { token: string; expiresAt: string } {
    const now = Date.now();
    this.repo.deleteExpiredSessions(new Date(now).toISOString());
    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const expiresAt = new Date(now + this.config.sessionTtlMs).toISOString();
    this.repo.createSession({
      tokenHash,
      userId,
      createdAt: new Date(now).toISOString(),
      expiresAt,
    });
    return { token, expiresAt };
  }

  requireAuth(req: IncomingMessage): AuthContext {
    const token = extractBearerToken(req);
    if (!token) {
      throw new HttpError(401, 'UNAUTHORIZED', '请先登录后再访问此资源');
    }
    const tokenHash = hashSessionToken(token);
    const session = this.repo.findSessionByTokenHash(tokenHash);
    if (!session) {
      throw new HttpError(401, 'UNAUTHORIZED', '登录状态无效或已退出');
    }
    if (Date.parse(session.expiresAt) <= Date.now()) {
      this.repo.deleteSessionByTokenHash(tokenHash);
      throw new HttpError(401, 'SESSION_EXPIRED', '登录已过期，请重新登录');
    }
    const userRecord = this.repo.findUserById(session.userId);
    if (!userRecord) {
      this.repo.deleteSessionByTokenHash(tokenHash);
      throw new HttpError(401, 'UNAUTHORIZED', '账户不存在');
    }
    const syncConsent =
      this.repo.getSyncConsent(userRecord.id) ?? {
        userId: userRecord.id,
        enabled: false,
        consentVersion: this.config.consentVersion,
        consentedAt: null,
        revokedAt: null,
        updatedAt: new Date().toISOString(),
      };
    return {
      user: toPublicProfile(userRecord),
      tokenHash,
      syncConsent,
    };
  }

  logout(tokenHash: string): void {
    this.repo.deleteSessionByTokenHash(tokenHash);
  }

  async deleteAccount(auth: AuthContext, password: string): Promise<void> {
    const userRecord = this.repo.findUserById(auth.user.id);
    if (!userRecord) {
      throw new HttpError(404, 'USER_NOT_FOUND', '账户不存在');
    }
    const ok = await verifyPassword(
      password ?? '',
      userRecord.passwordHash,
      userRecord.passwordSalt,
    );
    if (!ok) {
      throw new HttpError(403, 'PASSWORD_MISMATCH', '密码不正确，未执行账户删除');
    }
    this.repo.deleteUserCascade(auth.user.id);
  }
}
