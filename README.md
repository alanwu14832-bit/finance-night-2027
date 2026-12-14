# 2027 財金之夜 工人招募網站

正式網址：https://finance-night-2027.pages.dev/

純靜態網站（HTML、CSS、JS），不用建置。推到 `main` 後，Cloudflare Pages 會自動部署。

## 檔案
- `index.html`：整個頁面，包含文字、測驗題目和部門資料
- `assets/img/`：網站用的照片（已調暗、加暈邊的 WebP）
- `assets/editor/editor.js`：網頁編輯模式（網址加 `#edit`，或在頁尾「© 2026 財金之夜」連點三下）

## 更新方式
1. 改 `index.html` 或換 `assets/img/` 裡的照片
2. commit 並推到 `main`
3. 約 1 分鐘後網站自動更新

Cloudflare Pages 設定：框架預設「無」、建置指令留空、輸出目錄 `/`。
