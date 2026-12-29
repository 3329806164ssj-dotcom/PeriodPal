import type {
  EncryptedSyncEnvelope,
  SyncConsentRecord,
  UserHealthData,
  UserProfile,
} from '@periodpal/core';
import { buildEncryptedSyncEnvelope, decryptSyncEnvelope } from './vault';

export interface CloudHealthStatus {
  online: boolean;
  storage?: string;
  encryptionAtRest?: string;
  freeProduct?: boolean;
}

export interface CloudAuthSession {
  token: string;
  user: UserProfile;
  syncConsent: SyncConsentRecord;
}

function normalizeBaseUrl(customBaseUrl: string): string {
  const trimmed = customBaseUrl.trim().replace(/\/+$/, '');
  return trimmed; // Empty string uses same-origin `/api/*` (Vite proxy in dev)
}

async function apiJson<T>(
  baseUrl: string,
  path: string,
  init: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(`${normalizeBaseUrl(baseUrl)}${path}`, {
    ...init,
    headers,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new Error(data?.message || `请求失败（HTTP ${res.status}）`);
  }
  return data as T;
}

export async function checkCloudHealth(baseUrl: string = ''): Promise<CloudHealthStatus> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${normalizeBaseUrl(baseUrl)}/api/health`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { online: false };
    const body = (await res.json()) as {
      status?: string;
      storage?: string;
      encryptionAtRest?: string;
      freeProduct?: boolean;
    };
    return {
      online: body.status === 'ok',
      storage: body.storage,
      encryptionAtRest: body.encryptionAtRest,
      freeProduct: body.freeProduct,
    };
  } catch {
    return { online: false };
  }
}

export async function registerOrLoginCloud(
  baseUrl: string,
  mode: 'register' | 'login',
  payload: { email: string; password: string; displayName?: string },
): Promise<CloudAuthSession> {
  const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
  const res = await apiJson<{
    token: string;
    user: UserProfile;
    syncConsent: SyncConsentRecord;
  }>(baseUrl, endpoint, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return {
    token: res.token,
    user: res.user,
    syncConsent: res.syncConsent,
  };
}

export async function updateCloudSyncConsent(
  baseUrl: string,
  token: string,
  options: { enabled: boolean; acceptedTerms?: boolean; deleteRemoteData?: boolean },
): Promise<SyncConsentRecord> {
  const res = await apiJson<{ syncConsent: SyncConsentRecord }>(
    baseUrl,
    '/api/consent/sync',
    {
      method: 'PUT',
      body: JSON.stringify({
        enabled: options.enabled,
        acceptedTerms: options.acceptedTerms,
        consentVersion: '1.0',
        deleteRemoteData: options.deleteRemoteData,
      }),
    },
    token,
  );
  return res.syncConsent;
}

export async function pushEncryptedSnapshot(
  baseUrl: string,
  token: string,
  healthData: UserHealthData,
  e2eePassword: string,
  baseRevision: number,
): Promise<{ revision: number; updatedAt: string }> {
  const envelope = await buildEncryptedSyncEnvelope(healthData, e2eePassword, baseRevision + 1);
  return apiJson<{ ok: true; revision: number; updatedAt: string }>(
    baseUrl,
    '/api/sync/snapshot',
    {
      method: 'PUT',
      body: JSON.stringify({
        envelope,
        baseRevision: baseRevision > 0 ? baseRevision : undefined,
      }),
    },
    token,
  );
}

export async function pullEncryptedSnapshot(
  baseUrl: string,
  token: string,
  e2eePassword: string,
  localUserId: string,
): Promise<{ data: UserHealthData; revision: number; updatedAt: string } | null> {
  const res = await apiJson<{ snapshot: EncryptedSyncEnvelope | null }>(
    baseUrl,
    '/api/sync/snapshot',
    { method: 'GET' },
    token,
  );
  if (!res.snapshot) return null;
  const decrypted = await decryptSyncEnvelope(res.snapshot, e2eePassword, localUserId);
  return {
    data: decrypted,
    revision: res.snapshot.revision,
    updatedAt: res.snapshot.updatedAt,
  };
}

export async function deleteCloudAccount(
  baseUrl: string,
  token: string,
  password: string,
): Promise<void> {
  await apiJson(
    baseUrl,
    '/api/auth/account',
    {
      method: 'DELETE',
      body: JSON.stringify({ password }),
    },
    token,
  );
}
