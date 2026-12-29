# 手机与多设备访问指南

PeriodPal 采用响应式 Web App + 标准 PWA 架构，不依赖任何手机品牌专属 API。

## 一、同一 Wi-Fi 下手机局域网预览（MVP 测试）

1. 在电脑上同时启动后端与前端：
   - 终端 A：`npm.cmd run dev:api`
   - 终端 B：`npm.cmd run dev:web`
2. 查看电脑局域网 IPv4 地址（PowerShell）：
   ```powershell
   Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } | Select-Object InterfaceAlias, IPAddress
   ```
3. 手机连接与电脑相同的 Wi-Fi，在浏览器中打开：`http://<电脑IP>:5173`（例如 `http://192.168.1.10:5173`）。
   - Vite 已配置 `/api` 代理转发到本机 `3001` 端口，手机只需访问 `5173` 即可同时使用前端与可选同步 API。
   - 如 Windows 防火墙拦截，请放行本机专用网络的 TCP `5173` 入站端口（开发结束可关闭）。

> **重要安全说明（HTTP vs HTTPS）**：
> - 局域网 `http://192.168.x.x` 下，浏览器不会启用 Service Worker 离线安装与原生 `crypto.subtle`。
> - PeriodPal 已内置同算法的纯 JS `AES-256-GCM` 加密兜底，因此局域网测试时本地保险库依然处于加密状态，页面也会诚实给出 HTTP 提示。
> - **正式上线或完整 PWA 离线安装必须使用 HTTPS 部署**（如 Cloudflare Pages / Vercel / Nginx + Let's Encrypt）。

## 二、各设备添加到主屏幕方法

- **iPhone（Safari）**：打开网址 → 点击底部「分享」图标 → 「添加到主屏幕」→ 「添加」。
- **Android（Chrome / Edge）**：打开网址 → 出现安装横幅点击「安装」，或右上角「⋮」→ 「添加到主屏幕 / 安装应用」。
- **华为手机（华为浏览器 / HarmonyOS）**：打开网址 → 底部/右上角菜单「≡ / ⋮」→ 「添加至桌面 / 快捷方式」→ 若提示请允许创建桌面快捷方式权限。
- **OPPO 手机（OPPO 浏览器 / ColorOS）**：打开网址 → 菜单「≡」→ 「添加到桌面 / 快捷方式」→ 允许系统创建桌面快捷方式权限。
- **Windows 电脑（Chrome / Edge）**：访问 `http://localhost:5173` 或正式 HTTPS 网址 → 点击地址栏右侧「安装」图标 → 「安装」。

## 三、兼容浏览器

- Chrome 90+
- Microsoft Edge 90+
- Apple Safari 15.4+（iOS / macOS）
- 华为浏览器、OPPO 浏览器（基于 Chromium 内核的新近版本）
