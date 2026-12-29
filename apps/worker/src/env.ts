/**
 * Minimal ambient types for Cloudflare Workers + D1 + Static Assets bindings.
 * Keeps @periodpal/worker zero-dependency and fast to typecheck locally.
 */
export interface D1ResultMeta {
  changes?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  success: boolean;
  results?: T[];
  meta?: D1ResultMeta;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<Array<D1Result<T>>>;
}

export interface StaticAssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface WorkerEnv {
  DB: D1Database;
  ASSETS?: StaticAssetsFetcher;
  PERIODPAL_ENCRYPTION_KEY: string; // Base64-encoded 32-byte key stored via `wrangler secret put`
  CONSENT_VERSION?: string;
  ALLOWED_ORIGINS?: string;
}
