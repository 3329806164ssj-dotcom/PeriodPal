import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  computeAnalyticsSummary,
  getLocalToday,
  hasFeatureAccess,
  predictCycle,
  sanitizeCustomSymptomName,
  validateDailyLogInput,
  validatePeriodInput,
  type AnalyticsSummary,
  type BuiltinSymptom,
  type CrampSeverity,
  type DailyLog,
  type FeatureKey,
  type FlowLevel,
  type MoodTag,
  type PeriodRecord,
  type PredictionResult,
  type SleepQuality,
  type UserHealthData,
} from '@periodpal/core';
import {
  clearEphemeralSession,
  deleteLocalAccountCascade,
  listLocalAccounts,
  loginLocalAccount,
  registerLocalAccount,
  restoreEphemeralSession,
  saveEncryptedHealthData,
  saveLocalSyncMeta,
  type AccountSummary,
  type LocalSyncMeta,
  type StoredLocalAccount,
} from '../lib/vault';
import {
  checkCloudHealth,
  deleteCloudAccount,
  pullEncryptedSnapshot,
  pushEncryptedSnapshot,
  registerOrLoginCloud,
  updateCloudSyncConsent,
  type CloudHealthStatus,
} from '../lib/syncClient';

interface AuthContextValue {
  initializing: boolean;
  accounts: AccountSummary[];
  activeAccount: StoredLocalAccount | null;
  healthData: UserHealthData | null;
  syncMeta: LocalSyncMeta | null;
  cloudStatus: CloudHealthStatus;
  cloudToken: string | null;
  prediction: PredictionResult | null;
  analytics: AnalyticsSummary | null;
  canUseFeature: (key: FeatureKey) => boolean;
  toast: string | null;
  showToast: (message: string) => void;

  refreshAccounts: () => Promise<void>;
  refreshCloudStatus: (customBaseUrl?: string) => Promise<CloudHealthStatus>;
  register: (input: { email: string; password: string; displayName: string }) => Promise<void>;
  login: (input: { email: string; password: string }) => Promise<void>;
  logout: () => void;
  deleteAccount: (password: string, alsoDeleteCloud: boolean) => Promise<void>;

  upsertPeriod: (input: { id?: string; startDate: string; endDate: string | null; note?: string }) => Promise<void>;
  deletePeriod: (periodId: string) => Promise<void>;
  upsertDailyLog: (input: {
    date: string;
    flow: FlowLevel;
    cramps: CrampSeverity;
    symptoms: BuiltinSymptom[];
    customSymptoms: string[];
    moods: MoodTag[];
    sleepQuality: SleepQuality | null;
    sleepHours: number | null;
    note?: string;
  }) => Promise<void>;
  deleteDailyLog: (date: string) => Promise<void>;
  addCustomSymptomTag: (rawName: string) => Promise<string | null>;

  connectCloudSync: (options: {
    apiBaseUrl: string;
    cloudMode: 'register' | 'login';
    cloudPassword: string;
    acceptedTerms: boolean;
  }) => Promise<void>;
  pushToCloud: (e2eePassword: string) => Promise<void>;
  pullFromCloud: (e2eePassword: string) => Promise<void>;
  revokeCloudSync: (deleteRemoteData: boolean) => Promise<void>;
  updateApiBaseUrl: (apiBaseUrl: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function makeRecordId(prefix: string): string {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [initializing, setInitializing] = useState(true);
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [activeAccount, setActiveAccount] = useState<StoredLocalAccount | null>(null);
  const [vaultKey, setVaultKey] = useState<Uint8Array | null>(null);
  const [healthData, setHealthData] = useState<UserHealthData | null>(null);
  const [syncMeta, setSyncMeta] = useState<LocalSyncMeta | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudHealthStatus>({ online: false });
  const [cloudToken, setCloudToken] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const today = useMemo(() => getLocalToday(), []);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const refreshAccounts = useCallback(async () => {
    const list = await listLocalAccounts();
    setAccounts(list);
  }, []);

  const refreshCloudStatus = useCallback(
    async (customBaseUrl?: string): Promise<CloudHealthStatus> => {
      const target = customBaseUrl !== undefined ? customBaseUrl : (syncMeta?.apiBaseUrl ?? '');
      const status = await checkCloudHealth(target);
      setCloudStatus(status);
      return status;
    },
    [syncMeta?.apiBaseUrl],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [list, restored, health] = await Promise.all([
          listLocalAccounts(),
          restoreEphemeralSession(),
          checkCloudHealth(''),
        ]);
        if (cancelled) return;
        setAccounts(list);
        setCloudStatus(health);
        if (restored) {
          setActiveAccount(restored.account);
          setVaultKey(restored.vaultKey);
          setHealthData(restored.healthData);
          setSyncMeta(restored.syncMeta);
        }
      } finally {
        if (!cancelled) setInitializing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const register = useCallback(
    async (input: { email: string; password: string; displayName: string }) => {
      const res = await registerLocalAccount(input);
      setActiveAccount(res.account);
      setVaultKey(res.vaultKey);
      setHealthData(res.healthData);
      setSyncMeta(res.syncMeta);
      setCloudToken(null);
      await refreshAccounts();
      showToast('账户已创建，健康数据默认在本地加密保存');
    },
    [refreshAccounts, showToast],
  );

  const login = useCallback(
    async (input: { email: string; password: string }) => {
      const res = await loginLocalAccount(input);
      setActiveAccount(res.account);
      setVaultKey(res.vaultKey);
      setHealthData(res.healthData);
      setSyncMeta(res.syncMeta);
      setCloudToken(null);
      await refreshAccounts();
      showToast(`欢迎回来，${res.account.displayName}`);
    },
    [refreshAccounts, showToast],
  );

  const logout = useCallback(() => {
    clearEphemeralSession();
    setActiveAccount(null);
    setVaultKey(null);
    setHealthData(null);
    setSyncMeta(null);
    setCloudToken(null);
    showToast('已安全退出，内存中的解密数据已清除');
  }, [showToast]);

  const deleteAccount = useCallback(
    async (password: string, alsoDeleteCloud: boolean) => {
      if (!activeAccount) return;
      if (alsoDeleteCloud && cloudToken) {
        await deleteCloudAccount(syncMeta?.apiBaseUrl ?? '', cloudToken, password);
      }
      await deleteLocalAccountCascade(activeAccount, password);
      setActiveAccount(null);
      setVaultKey(null);
      setHealthData(null);
      setSyncMeta(null);
      setCloudToken(null);
      await refreshAccounts();
      showToast('账户与所有个人健康记录已彻底删除');
    },
    [activeAccount, cloudToken, refreshAccounts, showToast, syncMeta?.apiBaseUrl],
  );

  const persistData = useCallback(
    async (next: UserHealthData) => {
      if (!activeAccount || !vaultKey) throw new Error('账户未解锁');
      const saved = await saveEncryptedHealthData(activeAccount.id, vaultKey, next);
      setHealthData(saved);
    },
    [activeAccount, vaultKey],
  );

  const upsertPeriod = useCallback(
    async (input: { id?: string; startDate: string; endDate: string | null; note?: string }) => {
      if (!activeAccount || !healthData) throw new Error('请先登录');
      const checked = validatePeriodInput(input);
      if (!checked.ok) throw new Error(checked.error);
      const nowIso = new Date().toISOString();

      let nextPeriods: PeriodRecord[];
      if (input.id) {
        nextPeriods = healthData.periods.map((p) =>
          p.id === input.id
            ? {
                ...p,
                startDate: checked.value.startDate,
                endDate: checked.value.endDate,
                note: checked.value.note,
                updatedAt: nowIso,
              }
            : p,
        );
      } else {
        const record: PeriodRecord = {
          id: makeRecordId('prd'),
          userId: activeAccount.id,
          startDate: checked.value.startDate,
          endDate: checked.value.endDate,
          note: checked.value.note,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        nextPeriods = [...healthData.periods, record];
      }

      nextPeriods.sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
      await persistData({ ...healthData, periods: nextPeriods });
      showToast(input.id ? '已更新经期记录，预测已重新计算' : '已记录经期，预测已自动更新');
    },
    [activeAccount, healthData, persistData, showToast],
  );

  const deletePeriod = useCallback(
    async (periodId: string) => {
      if (!healthData) return;
      const nextPeriods = healthData.periods.filter((p) => p.id !== periodId);
      await persistData({ ...healthData, periods: nextPeriods });
      showToast('已删除经期记录，预测已重新计算');
    },
    [healthData, persistData, showToast],
  );

  const upsertDailyLog = useCallback(
    async (input: {
      date: string;
      flow: FlowLevel;
      cramps: CrampSeverity;
      symptoms: BuiltinSymptom[];
      customSymptoms: string[];
      moods: MoodTag[];
      sleepQuality: SleepQuality | null;
      sleepHours: number | null;
      note?: string;
    }) => {
      if (!activeAccount || !healthData) throw new Error('请先登录');
      const checked = validateDailyLogInput(input);
      if (!checked.ok) throw new Error(checked.error);
      const nowIso = new Date().toISOString();

      const existing = healthData.dailyLogs.find((l) => l.date === checked.value.date);
      let nextLogs: DailyLog[];
      if (existing) {
        nextLogs = healthData.dailyLogs.map((l) =>
          l.date === checked.value.date
            ? { ...l, ...checked.value, updatedAt: nowIso }
            : l,
        );
      } else {
        const record: DailyLog = {
          id: makeRecordId('log'),
          userId: activeAccount.id,
          ...checked.value,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        nextLogs = [...healthData.dailyLogs, record];
      }

      const nextLibrary = Array.from(
        new Set([...healthData.customSymptomLibrary, ...checked.value.customSymptoms]),
      ).slice(0, 50);

      await persistData({
        ...healthData,
        dailyLogs: nextLogs,
        customSymptomLibrary: nextLibrary,
      });
      showToast('已保存今日身体与症状记录');
    },
    [activeAccount, healthData, persistData, showToast],
  );

  const deleteDailyLog = useCallback(
    async (date: string) => {
      if (!healthData) return;
      const nextLogs = healthData.dailyLogs.filter((l) => l.date !== date);
      await persistData({ ...healthData, dailyLogs: nextLogs });
      showToast('已清除该日症状记录');
    },
    [healthData, persistData, showToast],
  );

  const addCustomSymptomTag = useCallback(
    async (rawName: string): Promise<string | null> => {
      if (!healthData) return null;
      const clean = sanitizeCustomSymptomName(rawName);
      if (!clean) return null;
      if (!healthData.customSymptomLibrary.includes(clean)) {
        await persistData({
          ...healthData,
          customSymptomLibrary: [...healthData.customSymptomLibrary, clean].slice(0, 50),
        });
      }
      return clean;
    },
    [healthData, persistData],
  );

  const connectCloudSync = useCallback(
    async (options: {
      apiBaseUrl: string;
      cloudMode: 'register' | 'login';
      cloudPassword: string;
      acceptedTerms: boolean;
    }) => {
      if (!activeAccount || !syncMeta) throw new Error('请先登录本地账户');
      if (!options.acceptedTerms) {
        throw new Error('开启云端同步前必须明确同意隐私与同步授权说明');
      }
      const health = await checkCloudHealth(options.apiBaseUrl);
      setCloudStatus(health);
      if (!health.online) {
        throw new Error('同步服务当前未连接，请确认 PeriodPal API 已启动或检查地址');
      }
      const session = await registerOrLoginCloud(options.apiBaseUrl, options.cloudMode, {
        email: activeAccount.email,
        password: options.cloudPassword,
        displayName: activeAccount.displayName,
      });
      const consent = await updateCloudSyncConsent(options.apiBaseUrl, session.token, {
        enabled: true,
        acceptedTerms: true,
      });
      setCloudToken(session.token);
      const updatedMeta: LocalSyncMeta = {
        ...syncMeta,
        apiBaseUrl: options.apiBaseUrl,
        consentEnabled: consent.enabled,
        consentVersion: consent.consentVersion,
        consentedAt: consent.consentedAt,
        revokedAt: null,
        cloudLinkedEmail: session.user.email,
      };
      await saveLocalSyncMeta(updatedMeta);
      setSyncMeta(updatedMeta);
      showToast('已连接云端同步服务并记录您的明确授权');
    },
    [activeAccount, showToast, syncMeta],
  );

  const pushToCloud = useCallback(
    async (e2eePassword: string) => {
      if (!activeAccount || !healthData || !syncMeta || !cloudToken) {
        throw new Error('请先连接云端同步服务');
      }
      const res = await pushEncryptedSnapshot(
        syncMeta.apiBaseUrl,
        cloudToken,
        healthData,
        e2eePassword,
        syncMeta.lastSyncedRevision,
      );
      const updatedMeta: LocalSyncMeta = {
        ...syncMeta,
        lastSyncedAt: res.updatedAt,
        lastSyncedRevision: res.revision,
      };
      await saveLocalSyncMeta(updatedMeta);
      setSyncMeta(updatedMeta);
      showToast(`已端到端加密上传（版本 #${res.revision}）`);
    },
    [activeAccount, cloudToken, healthData, showToast, syncMeta],
  );

  const pullFromCloud = useCallback(
    async (e2eePassword: string) => {
      if (!activeAccount || !syncMeta || !cloudToken) {
        throw new Error('请先连接云端同步服务');
      }
      const pulled = await pullEncryptedSnapshot(
        syncMeta.apiBaseUrl,
        cloudToken,
        e2eePassword,
        activeAccount.id,
      );
      if (!pulled) {
        showToast('云端暂无已备份的加密快照');
        return;
      }
      await persistData(pulled.data);
      const updatedMeta: LocalSyncMeta = {
        ...syncMeta,
        lastSyncedAt: pulled.updatedAt,
        lastSyncedRevision: pulled.revision,
      };
      await saveLocalSyncMeta(updatedMeta);
      setSyncMeta(updatedMeta);
      showToast(`已从云端解密恢复（版本 #${pulled.revision}）`);
    },
    [activeAccount, cloudToken, persistData, showToast, syncMeta],
  );

  const revokeCloudSync = useCallback(
    async (deleteRemoteData: boolean) => {
      if (!syncMeta) return;
      if (cloudToken) {
        await updateCloudSyncConsent(syncMeta.apiBaseUrl, cloudToken, {
          enabled: false,
          deleteRemoteData,
        });
      }
      const updatedMeta: LocalSyncMeta = {
        ...syncMeta,
        consentEnabled: false,
        revokedAt: new Date().toISOString(),
        ...(deleteRemoteData ? { lastSyncedRevision: 0, lastSyncedAt: null } : {}),
      };
      await saveLocalSyncMeta(updatedMeta);
      setSyncMeta(updatedMeta);
      setCloudToken(null);
      showToast(deleteRemoteData ? '已撤回同步授权并删除云端密文备份' : '已关闭云端同步，恢复纯本地模式');
    },
    [cloudToken, showToast, syncMeta],
  );

  const updateApiBaseUrl = useCallback(
    async (apiBaseUrl: string) => {
      if (!syncMeta) return;
      const updatedMeta = { ...syncMeta, apiBaseUrl: apiBaseUrl.trim() };
      await saveLocalSyncMeta(updatedMeta);
      setSyncMeta(updatedMeta);
      await refreshCloudStatus(apiBaseUrl.trim());
    },
    [refreshCloudStatus, syncMeta],
  );

  const prediction = useMemo(() => {
    if (!healthData) return null;
    return predictCycle(healthData.periods, today);
  }, [healthData, today]);

  const analytics = useMemo(() => {
    if (!healthData) return null;
    return computeAnalyticsSummary(healthData.periods, healthData.dailyLogs, today);
  }, [healthData, today]);

  const canUseFeature = useCallback((key: FeatureKey) => hasFeatureAccess(key), []);

  return (
    <AuthContext.Provider
      value={{
        initializing,
        accounts,
        activeAccount,
        healthData,
        syncMeta,
        cloudStatus,
        cloudToken,
        prediction,
        analytics,
        canUseFeature,
        toast,
        showToast,
        refreshAccounts,
        refreshCloudStatus,
        register,
        login,
        logout,
        deleteAccount,
        upsertPeriod,
        deletePeriod,
        upsertDailyLog,
        deleteDailyLog,
        addCustomSymptomTag,
        connectCloudSync,
        pushToCloud,
        pullFromCloud,
        revokeCloudSync,
        updateApiBaseUrl,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
