import { useState } from 'react';
import { Download, Smartphone, Monitor } from 'lucide-react';
import { detectDeviceHint, type BeforeInstallPromptEvent } from '../lib/pwa';
import { Button, ModalSheet } from './ui';

export function InstallGuideModal({
  open,
  onClose,
  deferredPrompt,
  onPromptInstalled,
}: {
  open: boolean;
  onClose: () => void;
  deferredPrompt: BeforeInstallPromptEvent | null;
  onPromptInstalled: () => void;
}) {
  const detected = detectDeviceHint();
  const [tab, setTab] = useState<'android' | 'huawei' | 'oppo' | 'ios' | 'desktop'>(
    detected === 'ios-safari'
      ? 'ios'
      : detected === 'huawei'
        ? 'huawei'
        : detected === 'oppo'
          ? 'oppo'
          : detected === 'android-chrome'
            ? 'android'
            : 'desktop',
  );

  const handleNativeInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const res = await deferredPrompt.userChoice;
    if (res.outcome === 'accepted') {
      onPromptInstalled();
      onClose();
    }
  };

  const guides = {
    ios: {
      title: 'iPhone（Safari 浏览器）',
      steps: [
        '使用 iPhone 自带的 Safari 浏览器打开 PeriodPal 网址。',
        '点击底部中间的「分享」按钮（向上箭头的方框图标）。',
        '向下滑动菜单，选择「添加到主屏幕」。',
        '确认名称为 PeriodPal 后点击右上角「添加」，即可像 App 一样从桌面独立启动。',
      ],
    },
    android: {
      title: 'Android（Chrome / Edge 浏览器）',
      steps: [
        '使用 Chrome 或 Edge 打开 PeriodPal 网址（正式安装到桌面需 HTTPS 或 localhost）。',
        '如果上方出现「一键安装到主屏幕」按钮，直接点击即可。',
        '否则点击右上角「⋮」菜单，选择「添加到主屏幕」或「安装应用」。',
        '局域网 HTTP 测试阶段也可先添加桌面快捷书签，数据仍独立加密保存在浏览器中。',
      ],
    },
    huawei: {
      title: '华为手机（华为浏览器 / HarmonyOS）',
      steps: [
        '使用华为浏览器（或 Chrome / Edge）打开 PeriodPal 网址。',
        '点击底部或右上角菜单「≡ / ⋮」，找到「添加至桌面 / 添加快捷方式」。',
        '若浏览器提示「允许创建桌面快捷方式」，请在系统权限中允许。',
        '未依赖华为专属 API，跨设备功能保持一致。',
      ],
    },
    oppo: {
      title: 'OPPO 手机（OPPO 浏览器 / ColorOS）',
      steps: [
        '使用 OPPO 系统浏览器（或 Chrome / Edge）打开 PeriodPal 网址。',
        '点击菜单栏「≡」，选择「添加到桌面 / 添加快捷方式」。',
        '在系统权限提示中允许浏览器「创建桌面快捷方式」。',
        '点击桌面 PeriodPal 图标即可全屏使用。',
      ],
    },
    desktop: {
      title: 'Windows 电脑（Chrome / Edge）',
      steps: [
        '在 Chrome 或 Edge 中打开 PeriodPal。',
        '点击地址栏右侧的「安装图标」（带加号的电脑屏幕/方框）。',
        '点击「安装」后，PeriodPal 会以独立窗口运行，并固定到开始菜单或任务栏。',
      ],
    },
  };

  const active = guides[tab];

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title="添加到手机主屏幕 / 安装应用"
      subtitle="响应式 Web App + PWA，不绑定任何手机品牌专属接口"
    >
      {deferredPrompt ? (
        <div className="mb-4 rounded-2xl bg-[#FBECEF] border border-[#F2D5DD] p-4 flex items-center justify-between gap-3">
          <div className="text-[13px] text-[#7A3548]">
            当前浏览器支持直接安装 PeriodPal PWA 应用。
          </div>
          <Button size="sm" onClick={handleNativeInstall}>
            <Download className="h-3.5 w-3.5" />
            立即安装
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-1.5 mb-4">
        {(
          [
            ['ios', 'iPhone'],
            ['android', 'Android'],
            ['huawei', '华为'],
            ['oppo', 'OPPO'],
            ['desktop', 'Windows'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3 py-1.5 rounded-full text-[13px] font-medium transition-colors cursor-pointer ${
              tab === id
                ? 'bg-[#2F2A2C] text-white'
                : 'bg-[#F3EDE9] text-[#685F63] hover:bg-[#EAE1DC]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="rounded-2xl bg-white border border-[#EDE5E1] p-4">
        <div className="flex items-center gap-2 font-medium text-[14.5px] text-[#2F2A2C]">
          {tab === 'desktop' ? (
            <Monitor className="h-4 w-4 text-[#8F7EC0]" />
          ) : (
            <Smartphone className="h-4 w-4 text-[#D9788D]" />
          )}
          {active.title}
        </div>
        <ol className="mt-3 space-y-2.5 text-[13.5px] text-[#685F63] list-decimal list-inside leading-relaxed">
          {active.steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      </div>

      <p className="mt-3 text-[12px] leading-relaxed text-[#988E92]">
        安全说明：浏览器要求完整的离线 Service Worker 与标准 WebCrypto 加密在 HTTPS（或电脑本机 localhost）下启用。局域网 HTTP 手机访问时，本应用会自动切换至同算法的纯 JS 加密模块（@noble AES-256-GCM）保障本地加密存储，但正式上线时必须使用 HTTPS 部署。
      </p>
    </ModalSheet>
  );
}
