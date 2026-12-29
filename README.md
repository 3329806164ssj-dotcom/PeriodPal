# PeriodPal — 智能经期健康管理平台

温柔、科学、隐私优先的**完全免费**多用户经期健康管理工具（第一阶段 MVP）。

## 目录结构

```
PeriodPal/
├── packages/core/       # @periodpal/core：独立封装的数据模型、智能预测算法、统计分析、功能清单
├── apps/api/            # @periodpal/api：Node.js + TypeScript + SQLite 后端（鉴权、隔离、授权网关、AES-256-GCM 静态加密）
├── apps/web/            # @periodpal/web：React 19 + Vite + Tailwind v4 响应式 Web App + PWA（本地加密保险库）
└── docs/
    ├── architecture.md  # 架构、数据隔离、端到端加密与跨设备同步方案
    ├── mobile-access.md # Android / 华为 / OPPO / iPhone / Windows 访问与主屏幕安装指南
    └── phase-roadmap.md # 第一阶段已完成清单 vs 第二～三阶段待开发清单（全部免费）
```

## 快速启动（Windows PowerShell）

> 如系统提示 `npm.ps1` 执行策略受限，请直接使用 `npm.cmd`。

```powershell
# 1. 安装依赖（首次）
cd PeriodPal
npm.cmd install

# 2. 构建共享核心并运行核心 + 后端测试
npm.cmd test

# 3. 终端 A：启动后端 API（可选；不启动也能在纯本地加密模式下完整使用）
npm.cmd run dev:api

# 4. 终端 B：启动响应式 Web / PWA 开发服务（已监听 0.0.0.0:5173，并代理 /api）
npm.cmd run dev:web
```

打开浏览器访问 `http://localhost:5173`。

## 产品核心原则

- **完全免费、无付费墙、无广告**：所有已实现功能对全部用户开放，不接入支付系统，不插广告，不出售用户数据。
- **不预设 28 天周期**：完全依赖用户本人历史记录，数据不足时诚实提示，波动较大时自动放宽区间并标记低可信度，绝不虚构准确率百分比。
- **零虚假健康数据**：新注册账户完全空白，测试样本仅存在于自动化单元测试中。
- **默认本地加密存储**：使用 `PBKDF2-SHA256` + `AES-256-GCM` 在 IndexedDB 中按用户严格隔离保存。
- **显式授权云同步**：仅在用户明确勾选同意书后，才通过端到端加密信封上传至后端。

详情请查看 [架构说明](docs/architecture.md)、[手机访问指南](docs/mobile-access.md)、[零成本公网部署指南](docs/deploy-free.md) 与 [阶段规划清单](docs/phase-roadmap.md)。
