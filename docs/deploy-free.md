# PeriodPal 零成本公网 HTTPS 部署指南（\$0 / 月）

PeriodPal 是**完全免费、无广告、无收费接口**的产品。以下两种部署方案均支持 **0 元起步 + 自动 HTTPS + 手机添加到主屏幕（PWA）+ 原生 WebCrypto AES-256-GCM 加密**。

---

## 方案对比

| 维度 | 方案 A：纯前端静态托管（推荐先上） | 方案 B：Cloudflare Workers + D1（完整版） |
| --- | --- | --- |
| 月费 | **\$0**（免费额度内） | **\$0**（免费额度内） |
| 需不需要数据库 | 不需要（纯本地加密保险库） | 内置 Cloudflare D1（Serverless SQLite） |
| 可选跨设备云同步 | 暂不启用（支持手动 JSON/CSV 备份导入导出） | **支持**（显式授权 + 双层 AES-256-GCM） |
| 上手难度 | ⭐ 5 分钟 | ⭐⭐ 10 分钟（几条命令行） |
| 隐私程度 | 数据 **100% 只在用户自己手机** | 服务端仅存密文信封，不可读明文 |

> **国内网络访问诚实提示**：
> - `*.pages.dev`、`*.vercel.app`、`*.workers.dev` 等默认免费域名在中国大陆部分网络环境下可能较慢或间歇无法直连；如需给大量国内朋友/同学稳定使用，可绑定**自己的域名**（国内部署或国内 CDN 托管通常需按规定完成域名 ICP 备案）。
> - 如需纯静态且更贴近国内网络，也可将构建产物 `apps/web/dist` 部署到**腾讯云 EdgeOne Pages**（提供免费额度，按平台规则操作）或 **Cloudflare Pages + 自定义域名**。

---

## 方案 A：5 分钟部署纯前端 HTTPS（本地加密模式）

适合快速分享给朋友/同学，零服务器、零数据库、零维护成本。

### A1. 使用 Vercel（已内置 [vercel.json](../vercel.json)）

1. 将 `PeriodPal` 推送到你的 GitHub 私有或公开仓库。
2. 登录 Vercel，点击 **Add New → Project**，导入该仓库。
3. 无需手动改构建配置（`vercel.json` 已设置 `npm run build:core && npm run build:web`，输出目录 `apps/web/dist`）。
4. 点击 **Deploy**，几秒后获得 `https://你的项目.vercel.app`。

### A2. 使用 Cloudflare Pages（已内置 `_headers` 与 `_redirects`）

1. 登录 Cloudflare 控制台 → **Workers & Pages → Create → Pages → Connect to Git**。
2. 选择 `PeriodPal` 仓库，填写构建设置：
   - **Build command**：`npm run build:core && npm run build:web`
   - **Build output directory**：`apps/web/dist`
   - **Environment variables**：`NODE_VERSION` = `22`
3. 点击 **Save and Deploy**，获得免费 HTTPS 地址。

---

## 方案 B：0 元完整版（前端 HTTPS + 可选端到端加密云同步）

基于 **Cloudflare Workers Static Assets + Cloudflare D1**，把前端网页和 `/api/*` 同步后端部署在同一个域名下，零跨域问题。

### 官方免费额度参考
- **静态资源请求**（HTML/JS/CSS/图标）：免费且不限次数（单个文件 ≤ 25 MiB，文件总数 ≤ 20,000）。
- **Workers 动态 API 请求**：100,000 次 / 天（每次 CPU 时间 ≤ 10 ms）。
- **D1 Serverless SQLite**：5 GB 总存储（单库 ≤ 500 MB）、500 万行读取 / 天、10 万行写入 / 天、7 天时间回溯备份。

> **重要兼容性说明**：Cloudflare Workers 对 `crypto.subtle` 的 PBKDF2 迭代上限为 `100,000` 次，因此 `apps/worker/src/crypto.ts` 已严格采用 `100,000` 次（而浏览器本地客户端对健康数据信封加密仍使用 `120,000` 次，服务端不解密信封、只做外层 AES-256-GCM 静态加密）。

### 部署步骤（Windows PowerShell）

```powershell
cd PeriodPal

# 1. 构建共享核心、前端与 Worker
npm.cmd run build

# 2. 进入 worker 目录，复制配置文件模板
Set-Location apps\worker
Copy-Item wrangler.toml.example wrangler.toml

# 3. 登录 Cloudflare 账号（会打开浏览器授权）
npx.cmd wrangler login

# 4. 创建免费 D1 SQLite 数据库，把输出里的 database_id 填入 wrangler.toml
npx.cmd wrangler d1 create periodpal-db

# 5. 应用数据库建表迁移（远程 D1）
npx.cmd wrangler d1 migrations apply periodpal-db --remote

# 6. 生成 32 字节 Base64 服务端静态加密密钥（保存好这份密钥，不要提交到 Git！）
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

# 7. 把上一步生成的密钥写入 Worker Secret（按提示粘贴）
npx.cmd wrangler secret put PERIODPAL_ENCRYPTION_KEY

# 8. 一键发布前端静态资源 + 同步 API 到公网 HTTPS
npx.cmd wrangler deploy
```

发布成功后：
- 访问 `https://periodpal.<你的子域>.workers.dev` 即可使用（打开即为 **HTTPS**，手机可正常添加主屏幕并离线启动！）。
- 打开 `https://periodpal.<你的子域>.workers.dev/api/health` 应看到 `"status":"ok","storage":"d1","freeProduct":true`。
- 网页「隐私 → 可选端到端加密云同步」地址栏**留空**即自动走同源 `/api`，显示「同步服务在线」。

---

## 上线前安全与隐私检查清单

- [ ] **不要提交私钥/数据库 ID**：`wrangler.toml`、`.env`、`apps/api/data/` 均已加入 `.gitignore`。
- [ ] **不要使用真实用户数据做测试**：上线后自测请用临时测试邮箱并在测完后删除测试账户。
- [ ] **明确告知用户遗忘密码风险**：本地加密与端到端云同步采用零知识设计，如果用户忘记口令，管理员也无法恢复其明文数据。
- [ ] **非医疗免责声明保留**：当前界面与导出包已自带免责声明，面向公众推广时建议补充正式《隐私政策》与《用户协议》。
- [ ] **防滥用监控**：在 Cloudflare 控制台开启免费的基础速率限制（Rate Limiting）保护 `/api/auth/register` 与 `/api/auth/login`，避免免费 D1 写入额度被恶意刷满。
