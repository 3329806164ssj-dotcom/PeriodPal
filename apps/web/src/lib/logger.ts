/**
 * Privacy-safe logger.
 * Strictly prohibits logging menstrual dates, symptoms, notes, passwords, emails, or tokens.
 */
export const safeLog = {
  info(event: string, meta?: { code?: string; status?: number; count?: number }) {
    if (import.meta.env.DEV) {
      const safeMeta = meta
        ? {
            ...(meta.code ? { code: meta.code } : {}),
            ...(typeof meta.status === 'number' ? { status: meta.status } : {}),
            ...(typeof meta.count === 'number' ? { count: meta.count } : {}),
          }
        : undefined;
      console.info(`[PeriodPal] ${event}`, safeMeta ?? '');
    }
  },
  warn(event: string, code?: string) {
    if (import.meta.env.DEV) {
      console.warn(`[PeriodPal] ${event}`, code ?? '');
    }
  },
};
