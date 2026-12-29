import React from 'react';
import { X } from 'lucide-react';

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}) {
  const variants: Record<string, string> = {
    primary:
      'bg-[#D9788D] text-white hover:bg-[#C9667C] active:scale-[0.98] shadow-[0_6px_18px_-8px_rgba(217,120,141,0.7)] disabled:bg-[#E7C2CB]',
    secondary:
      'bg-white text-[#2F2A2C] border border-[#DFD4CE] hover:bg-[#FCF9F6] active:scale-[0.98]',
    soft: 'bg-[#FBECEF] text-[#B24F68] hover:bg-[#F7DCE4] active:scale-[0.98]',
    ghost: 'bg-transparent text-[#685F63] hover:bg-[#F4EEEA]',
    danger: 'bg-[#C44D5A] text-white hover:bg-[#AD3E4B] active:scale-[0.98]',
  };
  const sizes: Record<string, string> = {
    sm: 'px-3.5 py-2 text-[13px] rounded-xl',
    md: 'px-4.5 py-2.5 text-[14px] rounded-2xl',
    lg: 'px-5 py-3.5 text-[15px] rounded-2xl',
  };
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 font-medium transition-all duration-200 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Badge({
  tone = 'neutral',
  className = '',
  children,
}: {
  tone?: 'sakura' | 'lavender' | 'sage' | 'amber' | 'neutral';
  className?: string;
  children: React.ReactNode;
}) {
  const tones: Record<string, string> = {
    sakura: 'bg-[#FBECEF] text-[#B24F68] border-[#F2D5DD]',
    lavender: 'bg-[#F2EEF9] text-[#665599] border-[#E0D8F0]',
    sage: 'bg-[#EBF4F0] text-[#457260] border-[#D3E5DC]',
    amber: 'bg-[#FAF2E6] text-[#9C6F33] border-[#EEDEC5]',
    neutral: 'bg-[#F5F0EC] text-[#685F63] border-[#E8DFDA]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[12px] font-medium whitespace-nowrap ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function ModalSheet({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#2F2A2C]/28 backdrop-blur-[2px] animate-fade-in p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${maxWidth} max-h-[86dvh] flex flex-col bg-[#FCF9F6] border border-[#EDE5E1] rounded-t-[28px] sm:rounded-[28px] shadow-[0_24px_60px_-20px_rgba(47,42,44,0.28)] animate-sheet-up safe-bottom`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 flex items-start justify-between gap-3 bg-[#FCF9F6] rounded-t-[28px] px-5 pt-5 pb-3 border-b border-[#EDE5E1]/70">
          <div>
            <h2 className="text-[18px] font-semibold tracking-tight text-[#2F2A2C]">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-[13px] text-[#685F63]">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F3EDE9] text-[#685F63] hover:bg-[#EAE1DC] transition-colors cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pt-4 pb-6">{children}</div>
      </div>
    </div>
  );
}

export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect width="64" height="64" rx="18" fill="#FFFFFF" stroke="#EDE5E1" strokeWidth="1.5" />
      <circle cx="32" cy="32" r="21" stroke="#EFE6E2" strokeWidth="3.5" />
      <path d="M32 11 A21 21 0 0 1 53 32" stroke="#D9788D" strokeWidth="4.5" strokeLinecap="round" />
      <path
        d="M46 47.5 A21 21 0 0 1 18 47.5"
        stroke="#8F7EC0"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeDasharray="3.5 5"
      />
      <circle cx="32" cy="32" r="9" fill="#FBECEF" />
      <circle cx="32" cy="32" r="4.2" fill="#D9788D" />
    </svg>
  );
}
