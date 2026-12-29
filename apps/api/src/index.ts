import { createApiServer } from './app.js';
import { loadConfig } from './config.js';
import { SqlitePeriodPalRepository } from './db/sqliteStore.js';

const config = loadConfig();
const repo = new SqlitePeriodPalRepository(config.dbPath);
const server = createApiServer({ config, repo });

server.listen(config.port, config.host, () => {
  process.stdout.write(
    `PeriodPal API listening on http://${config.host}:${config.port} (SQLite: ${config.dbPath})\n`,
  );
  process.stdout.write(
    `Note: Sensitive health payloads are never logged. PeriodPal is 100% free (no billing/ads).\n`,
  );
});

const shutdown = () => {
  server.close(() => {
    repo.close();
    process.exit(0);
  });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
