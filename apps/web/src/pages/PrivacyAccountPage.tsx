import { useState } from 'react';
import {
  Cloud,
  CloudOff,
  Download,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  exportDailyLogsAsCsv,
  exportPeriodsAsCsv,
  exportUserDataAsJson,
} from '../lib/exportData';
import type { BeforeInstallPromptEvent } from '../lib/pwa';
import { InstallGuideModal } from '../components/InstallGuideModal';
import { Badge, Button, ModalSheet } from '../components/ui';

export function PrivacyAccountPage({
  deferredPrompt,
  onPromptInstalled,
}: {
  deferredPrompt: BeforeInstallPromptEvent | null;
  onPromptInstalled: () => void;
}) {
  const {
    activeAccount,
    healthData,
    prediction,
    syncMeta,
    cloudStatus,
    cloudToken,
    logout,
    deleteAccount,
    refreshCloudStatus,
    connectCloudSync,
    pushToCloud,
    pullFromCloud,
    revokeCloudSync,
    updateApiBaseUrl,
    showToast,
  } = useAuth();

  const [installOpen, setInstallOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [alsoDeleteCloud, setAlsoDeleteCloud] = useState(true);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Cloud sync controls
  const [apiUrlInput, setApiUrlInput] = useState(syncMeta?.apiBaseUrl ?? '');
  const [cloudMode, setCloudMode] = useState<'register' | 'login'>('register');
  const [cloudPassword, setCloudPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);

  if (!activeAccount || !healthData || !prediction || !syncMeta) return null;

  const handleExportJson = () => {
    exportUserDataAsJson(activeAccount, healthData, prediction);
    showToast('已导出 JSON 备份文件');
  };

  const handleExportPeriodsCsv = () => {
    exportPeriodsAsCsv(healthData);
    showToast('已导出经期记录 CSV');
  };

  const handleExportLogsCsv = () => {
    exportDailyLogsAsCsv(healthData);
    showToast('已导出症状日志 CSV');
  };

  const handleConnectSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncError(null);
    setSyncBusy(true);
    try {
      await connectCloudSync({
        apiBaseUrl: apiUrlInput,
        cloudMode,
        cloudPassword,
        acceptedTerms,
      });
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : '连接失败');
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePush = async () => {
    if (!cloudPassword) {
      setSyncError('请输入加密口令以在本地完成 AES-256-GCM 加密后上传');
      return;
    }
    setSyncError(null);
    setSyncBusy(true);
    try {
      await pushToCloud(cloudPassword);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : '上传失败');
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePull = async () => {
    if (!cloudPassword) {
      setSyncError('请输入加密口令以解密云端备份');
      return;
    }
    setSyncError(null);
    setSyncBusy(true);
    try {
      await pullFromCloud(cloudPassword);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : '拉取或解密失败，请核对口令');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!window.confirm('关闭云端同步并删除云端已保存的密文备份？本地数据不会受影响。')) return;
    setSyncBusy(true);
    try {
      await revokeCloudSync(true);
    } finally {
      setSyncBusy(false);
    }
  };

  const handleConfirmDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    setDeleting(true);
    try {
      await deleteAccount(deletePassword, alsoDeleteCloud);
      setDeleteOpen(false);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : '删除失败');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-up">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight text-[#2F2A2C]">
          账户与隐私安全
        </h1>
        <p className="text-[13px] text-[#685F63]">
          默认纯本地加密存储；不用于广告定向，不向第三方出售数据
        </p>
      </div>

      {/* Active Account Card */}
      <section className="pp-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-[17px] font-semibold text-[#2F2A2C]">
              {activeAccount.displayName}
            </h2>
            <Badge tone="sage">数据独立隔离</Badge>
          </div>
          <p className="mt-1 text-[13.5px] text-[#685F63]">{activeAccount.email}</p>
          <p className="mt-1 text-[12px] text-[#988E92]">
            已保存 {healthData.periods.length} 条经期记录 · {healthData.dailyLogs.length} 条每日症状日志
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setInstallOpen(true)}>
            <Smartphone className="h-4 w-4 text-[#D9788D]" />
            添加到主屏幕
          </Button>
          <Button variant="secondary" size="sm" onClick={logout}>
            <LogOut className="h-4 w-4" />
            退出 / 切换账户
          </Button>
        </div>
      </section>

      {/* Optional Cloud Sync Panel (explicit opt-in consent, E2EE) */}
      <section className="pp-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {cloudStatus.online ? (
              <Cloud className="h-4.5 w-4.5 text-[#6F9C88]" />
            ) : (
              <CloudOff className="h-4.5 w-4.5 text-[#988E92]" />
            )}
            <h2 className="text-[16px] font-semibold text-[#2F2A2C]">
              可选端到端加密云同步
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={cloudStatus.online ? 'sage' : 'neutral'}>
              {cloudStatus.online ? '同步服务在线' : '未连接 · 纯本地模式'}
            </Badge>
            <button
              type="button"
              onClick={() => updateApiBaseUrl(apiUrlInput)}
              aria-label="检测同步服务状态"
              className="h-8 w-8 flex items-center justify-center rounded-full bg-[#F5EFEA] text-[#685F63] hover:bg-[#EBE2DB] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <p className="text-[13px] text-[#685F63] leading-relaxed">
          您的数据默认仅保存在本设备 IndexedDB 加密保险库中，不会上传任何服务器。若需跨设备备份，可先启动 PeriodPal API（或填写未来部署的 HTTPS 地址），并明确勾选授权条款。上传前数据会先在您的浏览器内以 AES-256-GCM 加密，服务端无法读取明文。
        </p>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={apiUrlInput}
            onChange={(e) => setApiUrlInput(e.target.value)}
            placeholder="默认留空（同源 /api 代理），或填 https://api.your-domain.com"
            className="flex-1 rounded-2xl border border-[#DFD4CE] bg-white px-4 py-2 text-[13px] text-[#2F2A2C] placeholder:text-[#B4A9AD]"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => refreshCloudStatus(apiUrlInput)}
          >
            检测连接
          </Button>
        </div>

        {cloudToken ? (
          <div className="rounded-2xl bg-[#EBF4F0]/75 border border-[#D3E5DC] p-4 space-y-3">
            <div className="text-[13px] text-[#355A4B]">
              已连接并授权：{syncMeta.cloudLinkedEmail ?? activeAccount.email}
              {syncMeta.lastSyncedAt ? (
                <span className="ml-2 text-[12px] opacity-80">
                  （最近同步：版本 #{syncMeta.lastSyncedRevision}）
                </span>
              ) : (
                <span className="ml-2 text-[12px] opacity-80">（尚未上传快照）</span>
              )}
            </div>
            <input
              type="password"
              value={cloudPassword}
              onChange={(e) => setCloudPassword(e.target.value)}
              placeholder="输入端到端加密口令用于加解密"
              className="w-full rounded-xl border border-[#C5DDD1] bg-white px-3.5 py-2 text-[13px]"
            />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={handlePush} disabled={syncBusy}>
                <Upload className="h-3.5 w-3.5" />
                加密上传至云端
              </Button>
              <Button size="sm" variant="secondary" onClick={handlePull} disabled={syncBusy}>
                <Download className="h-3.5 w-3.5" />
                从云端解密拉取
              </Button>
              <Button size="sm" variant="ghost" onClick={handleRevoke} disabled={syncBusy}>
                撤回授权并删云端备份
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleConnectSync} className="rounded-2xl bg-[#FCF9F6] border border-[#EDE5E1] p-4 space-y-3">
            <div className="flex gap-2 text-[12.5px]">
              <button
                type="button"
                onClick={() => setCloudMode('register')}
                className={`px-3 py-1 rounded-full cursor-pointer ${
                  cloudMode === 'register' ? 'bg-[#2F2A2C] text-white' : 'bg-[#EFE9E4] text-[#685F63]'
                }`}
              >
                首次注册云端账号
              </button>
              <button
                type="button"
                onClick={() => setCloudMode('login')}
                className={`px-3 py-1 rounded-full cursor-pointer ${
                  cloudMode === 'login' ? 'bg-[#2F2A2C] text-white' : 'bg-[#EFE9E4] text-[#685F63]'
                }`}
              >
                登录已有云端账号
              </button>
            </div>

            <input
              type="password"
              required
              minLength={8}
              value={cloudPassword}
              onChange={(e) => setCloudPassword(e.target.value)}
              placeholder="设置或输入云端账号与端到端加密口令（至少 8 位）"
              className="w-full rounded-xl border border-[#DFD4CE] bg-white px-3.5 py-2.5 text-[13px]"
            />

            <label className="flex items-start gap-2.5 text-[12.5px] text-[#685F63] cursor-pointer">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#D9788D]"
              />
              <span>
                我已阅读并明确同意：仅在本地完成 AES-256-GCM 加密后，将密文备份到上述同步服务；我可随时撤回授权并删除云端密文。
              </span>
            </label>

            <Button type="submit" size="sm" variant="secondary" disabled={syncBusy}>
              {syncBusy ? '正在连接…' : '明确授权并连接同步服务'}
            </Button>
          </form>
        )}

        {syncError ? (
          <div className="rounded-xl bg-[#FDF0F2] border border-[#F2D0D6] px-3.5 py-2 text-[12.5px] text-[#B24F68]">
            {syncError}
          </div>
        ) : null}
      </section>

      {/* Export Data */}
      <section className="pp-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Download className="h-4.5 w-4.5 text-[#8F7EC0]" />
          <h2 className="text-[16px] font-semibold text-[#2F2A2C]">导出个人数据</h2>
        </div>
        <p className="text-[13px] text-[#685F63]">
          所有健康数据完全归您所有。导出文件不包含密码哈希或密钥信息。
        </p>
        <div className="flex flex-wrap gap-2.5">
          <Button variant="secondary" size="sm" onClick={handleExportJson}>
            导出完整 JSON 备份
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportPeriodsCsv}>
            导出经期 CSV
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportLogsCsv}>
            导出症状日志 CSV
          </Button>
        </div>
      </section>

      {/* Privacy Commitments */}
      <section className="pp-card-subtle p-5 space-y-2">
        <div className="flex items-center gap-2 text-[14.5px] font-semibold text-[#2F2A2C]">
          <ShieldCheck className="h-4.5 w-4.5 text-[#6F9C88]" />
          隐私与安全原则
        </div>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-[12.5px] text-[#685F63] list-disc list-inside">
          <li>全部功能免费使用，无订阅付费墙</li>
          <li>默认本地加密存储，零数据自动上传</li>
          <li>不同账户拥有独立盐值与密文保险库，互不可读</li>
          <li>控制台与后端日志严禁输出详细健康记录</li>
          <li>不接广告 SDK、不出售用户健康信息</li>
          <li>仅在用户明确勾选授权后才允许云端同步</li>
        </ul>
      </section>

      {/* Danger Zone: Delete Account */}
      <section className="rounded-[24px] border border-[#F1CFD6] bg-[#FDF6F7] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-[15.5px] font-semibold text-[#9E354A]">删除账户与个人数据</h2>
          <p className="mt-0.5 text-[12.5px] text-[#8E5964]">
            此操作不可撤销，将永久清空本设备上该账户的所有经期记录、症状日志与加密保险库。
          </p>
        </div>
        <Button
          variant="danger"
          size="sm"
          onClick={() => {
            setDeletePassword('');
            setDeleteError(null);
            setDeleteOpen(true);
          }}
        >
          <Trash2 className="h-4 w-4" />
          删除账户
        </Button>
      </section>

      <ModalSheet
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="确认彻底删除账户"
        subtitle="请先建议导出 JSON 备份；删除后无法恢复"
      >
        <form onSubmit={handleConfirmDeleteAccount} className="space-y-4">
          <div className="rounded-2xl bg-[#FDF0F2] border border-[#F2D0D6] p-3.5 text-[13px] text-[#9E354A]">
            即将永久删除 <strong>{activeAccount.email}</strong> 及名下全部经期和症状记录。
          </div>

          <div>
            <label className="block text-[13px] font-medium text-[#2F2A2C] mb-1.5">
              输入该账户密码以确认删除
            </label>
            <input
              type="password"
              required
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              className="w-full rounded-2xl border border-[#DFD4CE] bg-white px-4 py-2.5 text-[14px]"
            />
          </div>

          {cloudToken ? (
            <label className="flex items-center gap-2 text-[13px] text-[#685F63] cursor-pointer">
              <input
                type="checkbox"
                checked={alsoDeleteCloud}
                onChange={(e) => setAlsoDeleteCloud(e.target.checked)}
                className="h-4 w-4 accent-[#C44D5A]"
              />
              同时删除已连接的云端账户与密文备份
            </label>
          ) : syncMeta.cloudLinkedEmail ? (
            <p className="rounded-xl bg-[#FAF2E6] border border-[#EEDEC5] px-3 py-2 text-[12px] text-[#9C6F33]">
              提示：此账户曾连接过云端同步（{syncMeta.cloudLinkedEmail}），目前云端会话未连接；如还需彻底删除云端登录账户本身，请先在上方登录云端后再执行删除。
            </p>
          ) : null}

          {deleteError ? (
            <div className="rounded-xl bg-[#FDF0F2] border border-[#F2D0D6] px-3 py-2 text-[12.5px] text-[#B24F68]">
              {deleteError}
            </div>
          ) : null}

          <div className="flex justify-end gap-2.5 pt-2">
            <Button type="button" variant="secondary" onClick={() => setDeleteOpen(false)}>
              取消
            </Button>
            <Button type="submit" variant="danger" disabled={deleting}>
              {deleting ? '正在删除…' : '永久删除'}
            </Button>
          </div>
        </form>
      </ModalSheet>

      <InstallGuideModal
        open={installOpen}
        onClose={() => setInstallOpen(false)}
        deferredPrompt={deferredPrompt}
        onPromptInstalled={onPromptInstalled}
      />
    </div>
  );
}
