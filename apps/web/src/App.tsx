import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppShell, type NavTab } from './components/AppShell';
import { BrandMark } from './components/ui';
import { AuthPage } from './pages/AuthPage';
import { HomePage } from './pages/HomePage';
import { CalendarPage } from './pages/CalendarPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { PrivacyAccountPage } from './pages/PrivacyAccountPage';
import type { BeforeInstallPromptEvent } from './lib/pwa';

function PeriodPalApp() {
  const { initializing, activeAccount } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    setActiveTab('home');
  }, [activeAccount?.id]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (initializing) {
    return (
      <div className="min-h-screen pp-backdrop flex flex-col items-center justify-center gap-3">
        <BrandMark size={48} />
        <p className="text-[13.5px] text-[#988E92]">正在打开加密空间…</p>
      </div>
    );
  }

  if (!activeAccount) {
    return <AuthPage />;
  }

  return (
    <AppShell activeTab={activeTab} onSelectTab={setActiveTab}>
      {activeTab === 'home' ? <HomePage onNavigate={setActiveTab} /> : null}
      {activeTab === 'calendar' ? <CalendarPage /> : null}
      {activeTab === 'analytics' ? <AnalyticsPage /> : null}
      {activeTab === 'privacy' ? (
        <PrivacyAccountPage
          deferredPrompt={deferredPrompt}
          onPromptInstalled={() => setDeferredPrompt(null)}
        />
      ) : null}
    </AppShell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <PeriodPalApp />
    </AuthProvider>
  );
}
