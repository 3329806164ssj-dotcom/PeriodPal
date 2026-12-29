export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  // Service workers work on HTTPS and localhost/127.0.0.1
  if (
    window.location.protocol !== 'https:' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return;
  }
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Fail silently; app still works normally without SW
    });
  });
}

export function isRunningStandalone(): boolean {
  if (window.matchMedia('(display-mode: standalone)').matches) return true;
  return Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
}

export type DeviceBrowserHint = 'ios-safari' | 'huawei' | 'oppo' | 'android-chrome' | 'desktop';

export function detectDeviceHint(): DeviceBrowserHint {
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios-safari';
  if (/huaweibrowser|harmonyos|huawei/.test(ua)) return 'huawei';
  if (/heytapbrowser|oppobrowser|coloros|oppo/.test(ua)) return 'oppo';
  if (/android/.test(ua)) return 'android-chrome';
  return 'desktop';
}
