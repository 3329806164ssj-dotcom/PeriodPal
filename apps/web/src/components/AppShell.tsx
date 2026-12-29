import React from 'react';
import {
  BarChart3,
  CalendarDays,
  Home,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from './ui';

export type NavTab = 'home' | 'calendar' | 'analytics' | 'privacy';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: '今日', icon: Home },
  { id: 'calendar', label: '日历', icon: CalendarDays },
  { id: 'analytics', label: '趋势', icon: BarChart3 },
  { id: 'privacy', label: '隐私', icon: ShieldCheck },
];

export function AppShell({
  activeTab,
  onSelectTab,
  children,
}: {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  children: React.ReactNode;
}) {
  const { activeAccount, toast } = useAuth();

  return (
    <div className="min-h-screen pp-backdrop flex flex-col lg:flex-row">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-[#EDE5E1] bg-white/75 backdrop-blur-md px-5 py-6 justify-between">
        <div>
          <div className="flex items-center gap-3 px-2 mb-8">
            <BrandMark size={38} />
            <div>
              <div className="text-[17px] font-semibold tracking-tight text-[#2F2A2C]">PeriodPal</div>
              <div className="text-[12px] text-[#988E92]">智能经期健康平台</div>
            </div>
          </div>

          <nav className="space-y-1.5" aria-label="主导航">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-[14px] font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-[#FBECEF] text-[#B24F68] shadow-[inset_0_0_0_1px_#F2D5DD]'
                      : 'text-[#685F63] hover:bg-[#F7F1EC] hover:text-[#2F2A2C]'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3">
          <div className="rounded-2xl bg-[#FCF9F6] border border-[#EDE5E1] p-3.5">
            <div className="flex items-center gap-2 text-[12px] font-medium text-[#457260]">
              <Lock className="h-3.5 w-3.5" />
              免费使用 · 本地加密
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-[#685F63]">
              {activeAccount?.displayName}
            </p>
            <p className="mt-0.5 text-[11px] text-[#988E92] truncate">{activeAccount?.email}</p>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-30 safe-top bg-[#FCF9F6]/88 backdrop-blur-md border-b border-[#EDE5E1]/70 px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BrandMark size={30} />
            <span className="text-[16px] font-semibold tracking-tight text-[#2F2A2C]">
              PeriodPal
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('privacy')}
            className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#EDE5E1] px-2.5 py-1 text-[12px] text-[#685F63] cursor-pointer"
          >
            <Lock className="h-3 w-3 text-[#6F9C88]" />
            <span className="max-w-[96px] truncate">{activeAccount?.displayName}</span>
          </button>
        </header>

        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-28 lg:py-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="底部导航"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/92 backdrop-blur-lg border-t border-[#EDE5E1] safe-bottom"
      >
        <div className="grid grid-cols-4 max-w-lg mx-auto px-2 pt-2 pb-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-2xl transition-colors cursor-pointer ${
                  active ? 'text-[#B24F68]' : 'text-[#988E92]'
                }`}
              >
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                    active ? 'bg-[#FBECEF]' : 'bg-transparent'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <span className="text-[11px] font-medium leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Subtle Toast Notification */}
      {toast ? (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] animate-fade-up pointer-events-none">
          <div className="rounded-full bg-[#2F2A2C] text-white text-[13px] font-medium px-4 py-2.5 shadow-lg">
            {toast}
          </div>
        </div>
      ) : null}
    </div>
  );
}
