# PeriodPal 架构与跨设备同步设计（Phase 1）

## 1. 分层架构

- **`@periodpal/core`（纯 TypeScript，零框架依赖）**
  - `types.ts`：统一的数据契约（`UserProfile`、`PeriodRecord`、`DailyLog`、`PredictionResult`、`AnalyticsSummary`、`SyncConsentRecord`、`EncryptedSyncEnvelope`、`FeatureCatalogItem`）。
  - `dateUtils.ts`：基于整数 UTC 午夜的本地 `YYYY-MM-DD` 日历计算，彻底规避 UTC+8 时区偏移与夏令时错误。
  - `prediction.ts`：独立封装的智能经期预测引擎（加权近期 3～6 个有效周期、保留全部历史、中位数/均值稳健混合、样本标准差 SD + MAD 波动窗口、异常间隔标记、数据不足与低可信度诚实提示、非医疗免责声明）。
  - `analytics.ts`：近 12 个月周期趋势、均值、变化量、经期持续时长、症状/情绪频率及不规律评估。
  - `entitlements.ts`：统一的功能开放清单（`FEATURE_CATALOG`、`hasFeatureAccess`、`IS_FREE_PRODUCT = true`）；所有已上线功能对全部用户完全免费开放，无订阅与支付表。
- **`@periodpal/api`（Node.js 原生 HTTP + `node:sqlite`）**
  - 通过 `PeriodPalRepository` 接口解耦数据库实现；阶段一使用内置 SQLite（`schema.sql` 兼容 PostgreSQL 字段约束），阶段二可平滑迁移至 PostgreSQL / Supabase / MySQL 而无需重写路由。
  - 密码存储：`scrypt` + 16 字节随机盐 + `timingSafeEqual` 校验。
  - 会话令牌：32 字节加密随机令牌，数据库仅存储 SHA-256 哈希。
  - 强制隔离：所有受保护接口仅从已验证会话提取 `auth.user.id`，SQL 查询严格绑定 `WHERE user_id = ?`，忽略客户端传入的任何 `userId`。
  - 授权门控：`/api/sync/snapshot` 在用户未明确开启 `sync_consents.enabled = 1` 时直接返回 `403 SYNC_CONSENT_REQUIRED`。
  - 双层加密：客户端先以 `PBKDF2-SHA256`（120,000 次迭代）+ `AES-256-GCM` 生成端到端密文信封；服务端落盘前再以环境变量密钥 `PERIODPAL_ENCRYPTION_KEY` 执行 `AES-256-GCM` 静态加密。
  - 日志脱敏：仅输出时间戳、HTTP 方法、归一化路由模板、状态码与耗时，严禁记录请求体、邮箱、令牌、经期日期或症状。
- **`@periodpal/web`（React 19 + Vite + Tailwind v4 + PWA）**
  - 本地加密保险库（`src/lib/vault.ts`）：按 `userId` 分离 IndexedDB 记录与加密盐值；在 HTTPS / `localhost` 下优先使用原生 Web Crypto，局域网 HTTP 手机调试环境下自动降级到同标准、同线格式的纯 JS `@noble/hashes` + `@noble/ciphers`（保持 100% 互通）。
  - 解密密钥生命周期：仅存于内存及当前标签页 `sessionStorage`（刷新页面保持流畅解锁；退出登录或关闭标签页立即清除，绝不写入 `localStorage` 或明文磁盘）。

## 2. 跨设备同步方案（Phase 1 已具备协议底座，Phase 2 扩展自动化）

1. **当前已实现（手动触发 E2EE 快照同步）**
   - 用户在「隐私 → 可选端到端加密云同步」确认 API 在线并勾选授权书。
   - 客户端用口令将 `UserHealthData` 打包加密为 `EncryptedSyncEnvelope`（附带 `revision` 与 `checksumSha256`），通过 `PUT /api/sync/snapshot` 上传；后端校验 `baseRevision` 防止静默覆盖（冲突返回 `409 REVISION_CONFLICT`）。
   - 在另一台设备登录同一云端账号后，输入相同口令即可拉取并解密恢复。
2. **阶段二增强规划**
   - 改为基于记录级时间戳 / 逻辑时钟（HLC / CRDT）的增量同步，自动合并多设备并发修改。
   - 增加邮箱验证、密码重置与恢复码（避免用户遗忘密码后无法解密 E2EE 数据）。
   - 引入后台静默同步队列与断网重试策略。
   - 部署正式 TLS/HTTPS 反向代理、PostgreSQL 托管数据库、密钥轮换（KMS）。
