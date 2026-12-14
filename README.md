# 2027 財金之夜 工人招募網站

正式網址：https://finception.alanwu14832.workers.dev/

純靜態網站（HTML、CSS、JS），不用建置。推到 `main` 後，Cloudflare Workers（專案 finception）會自動部署 `public/` 資料夾。

## 檔案
- `public/index.html`：整個頁面，包含文字、測驗題目和部門資料
- `public/assets/img/`：網站用的照片（已調暗、加暈邊的 WebP）
- `public/assets/editor/editor.js`：網頁編輯模式（網址加 `#edit`，或在頁尾「© 2026 財金之夜」連點三下）

## 更新方式
1. 改 `public/index.html` 或換 `public/assets/img/` 裡的照片
2. commit 並推到 `main`
3. 約 1 分鐘後網站自動更新

Cloudflare 設定：`wrangler.jsonc` 指定靜態檔資料夾 `public/`；部署指令 `npx wrangler deploy`，建置指令留空。
