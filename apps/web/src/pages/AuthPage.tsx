import { useState } from 'react';
import { ArrowRight, Lock, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isNativeWebCryptoAvailable } from '../lib/crypto';
import { BrandMark, Button } from '../components/ui';

export function AuthPage() {
  const { accounts, register, login } = useAuth();
  const [mode, setMode] = useState<'register' | 'login'>(
    accounts.length > 0 ? 'login' : 'register',
  );
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const webCryptoOk = isNativeWebCryptoAvailable();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'register') {
        await register({ email, password, displayName });
      } else {
        await login({ email, password });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen pp-backdrop flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch animate-fade-up">
        {/* Brand Story Panel */}
        <div className="lg:col-span-6 flex flex-col justify-between p-2 sm:p-4">
          <div>
            <div className="flex items-center gap-3">
              <BrandMark size={42} />
              <div>
                <div className="text-[20px] font-semibold tracking-tight text-[#2F2A2C]">
                  PeriodPal
                </div>
                <div className="text-[12.5px] text-[#988E92]">智能经期健康管理平台</div>
              </div>
            </div>

            <h1 className="mt-7 text-[28px] sm:text-[32px] font-semibold tracking-tight leading-[1.22] text-[#2F2A2C]">
              懂你的周期节奏，
              <br />
              也守住你的私密数据。
            </h1>
            <p className="mt-4 text-[14.5px] leading-relaxed text-[#685F63]">
              专为 18～30 岁女性打造的温柔、科学、可信赖的健康管理工具。不预设 28 天固定模板，尊重每个人的不规律波动，用真实的统计区间陪伴你认识身体变化。
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl bg-white/80 border border-[#EDE5E1] p-3.5">
              <Sparkles className="h-4 w-4 text-[#8F7EC0]" />
              <div className="mt-2 text-[13.5px] font-semibold text-[#2F2A2C]">
                波动感知预测
              </div>
              <p className="mt-1 text-[12px] text-[#685F63] leading-relaxed">
                依据近期 3～6 个真实周期与中位数，输出诚实的日期区间与可信度等级。
              </p>
            </div>
            <div className="rounded-2xl bg-white/80 border border-[#EDE5E1] p-3.5">
              <ShieldCheck className="h-4 w-4 text-[#6F9C88]" />
              <div className="mt-2 text-[13.5px] font-semibold text-[#2F2A2C]">
                多账户本地加密隔离
              </div>
              <p className="mt-1 text-[12px] text-[#685F63] leading-relaxed">
                每位用户拥有独立 AES-256-GCM 密文保险库，默认零上传、零广告追踪。
              </p>
            </div>
          </div>
        </div>

        {/* Auth Card */}
        <div className="lg:col-span-6 pp-card p-6 sm:p-8 flex flex-col justify-center">
          <div className="flex rounded-2xl bg-[#F5EFEA] p-1 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-2 text-[13.5px] font-medium rounded-xl transition-all cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-[#2F2A2C] shadow-sm'
                  : 'text-[#685F63] hover:text-[#2F2A2C]'
              }`}
            >
              创建新账户
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 text-[13.5px] font-medium rounded-xl transition-all cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-[#2F2A2C] shadow-sm'
                  : 'text-[#685F63] hover:text-[#2F2A2C]'
              }`}
            >
              登录已有账户
            </button>
          </div>

          {accounts.length > 0 && mode === 'login' ? (
            <div className="mb-4">
              <div className="text-[12px] text-[#988E92] mb-2">本设备已有独立账户（点选切换）：</div>
              <div className="flex flex-wrap gap-2">
                {accounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword('');
                      setError(null);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] border transition-colors cursor-pointer ${
                      email === acc.email
                        ? 'bg-[#FBECEF] border-[#E8BDC9] text-[#B24F68]'
                        : 'bg-[#FCF9F6] border-[#EDE5E1] text-[#685F63] hover:bg-[#F4EEEA]'
                    }`}
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    {acc.displayName}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' ? (
              <div>
                <label className="block text-[13px] font-medium text-[#2F2A2C] mb-1.5">
                  昵称
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="怎么称呼你？"
                  className="w-full rounded-2xl border border-[#DFD4CE] bg-white px-4 py-3 text-[14.5px] text-[#2F2A2C] placeholder:text-[#B4A9AD] focus:border-[#D9788D] focus:outline-none focus:ring-2 focus:ring-[#FBECEF]"
                />
              </div>
            ) : null}

            <div>
              <label className="block text-[13px] font-medium text-[#2F2A2C] mb-1.5">
                邮箱（作为账户唯一标识）
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-2xl border border-[#DFD4CE] bg-white px-4 py-3 text-[14.5px] text-[#2F2A2C] placeholder:text-[#B4A9AD] focus:border-[#D9788D] focus:outline-none focus:ring-2 focus:ring-[#FBECEF]"
              />
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#2F2A2C] mb-1.5">
                加密口令（至少 8 位）
              </label>
              <input
                type="password"
                required
                minLength={8}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? '请牢记口令，用于解密本地健康数据' : '输入密码解锁您的个人加密空间'}
                className="w-full rounded-2xl border border-[#DFD4CE] bg-white px-4 py-3 text-[14.5px] text-[#2F2A2C] placeholder:text-[#B4A9AD] focus:border-[#D9788D] focus:outline-none focus:ring-2 focus:ring-[#FBECEF]"
              />
            </div>

            {error ? (
              <div className="rounded-xl bg-[#FDF0F2] border border-[#F2D0D6] px-3.5 py-2.5 text-[13px] text-[#B24F68]">
                {error}
              </div>
            ) : null}

            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting
                ? mode === 'register'
                  ? '正在生成加密密钥并创建账户…'
                  : '正在验证并解密个人空间…'
                : mode === 'register'
                  ? '创建本地加密账户'
                  : '解锁并进入 PeriodPal'}
              {!submitting ? <ArrowRight className="h-4 w-4" /> : null}
            </Button>
          </form>

          <div className="mt-5 flex items-start gap-2 rounded-2xl bg-[#FCF9F6] border border-[#EDE5E1] px-3.5 py-2.5 text-[12px] leading-relaxed text-[#685F63]">
            <Lock className="h-3.5 w-3.5 text-[#6F9C88] mt-0.5 shrink-0" />
            <span>
              新账户完全空白，绝不预设虚假经期数据。密码仅用于本地 PBKDF2-SHA256 派生密钥与 AES-256-GCM 加密，遗忘密码将无法恢复密文。
            </span>
          </div>

          {!webCryptoOk ? (
            <div className="mt-3 rounded-xl bg-[#FAF2E6] border border-[#EEDEC5] px-3.5 py-2 text-[11.5px] leading-relaxed text-[#9C6F33]">
              提示：当前通过局域网 HTTP 访问（非 HTTPS）。本地存储已自动启用同标准纯 JS AES-256-GCM 加密；正式上线或长期日常使用请通过 HTTPS 访问。
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
