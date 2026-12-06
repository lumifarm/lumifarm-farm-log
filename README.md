# 光農合作社群工作日誌

光農合作社群的工作日誌，網址是 `log.lumifarm.org`，給管理者和志工記錄農務。只有加進成員名單的人能登入。用來記錄工時、收穫和土壤檢測，追蹤趨合農法實行後的變化。每筆紀錄可以選擇場域（目前是樸爪農園），也可以不指定。

- 設計文件：[docs/superpowers/specs/2026-12-06-farm-log-design.md](docs/superpowers/specs/2026-12-06-farm-log-design.md)
- 實作計畫：[docs/superpowers/plans/2026-12-06-farm-log.md](docs/superpowers/plans/2026-12-06-farm-log.md)

> 這個 repo 是公開的。**不要 commit 任何個資**：成員的名字和 Email、紀錄、照片、`.dev.vars` 都不能進 git。成員名單只存在 D1 和 Cloudflare Access 的設定裡。

## 架構

| 部分 | 內容 |
|---|---|
| 前端 | `public/`，原生 ES modules，不需要建置 |
| API | `functions/api/[[path]].js` → `src/api/router.js`（Pages Functions） |
| 資料 | Cloudflare D1 `lumifarm-farm-log`（migrations 在 `migrations/`） |
| 照片與備份 | Cloudflare R2 `lumifarm-farm-log`（`photos/`、`backups/`） |
| 登入 | Cloudflare Access（Google），API 另外驗證 Access JWT 並比對 `members` 表 |
| 每日備份 | `worker-backup/`，每天台北時間 03:00 把所有資料表匯出到 R2 |

## 本機開發

```bash
npm install
npm test                      # 執行全部測試
cp .dev.vars.example .dev.vars # 填入你自己的測試 Email
npm run db:local              # 建立本機資料庫
npx wrangler d1 execute lumifarm-farm-log --local --command "INSERT INTO members (id, email, display_name) VALUES ('m_1', 'you@example.com', '測試員')"
npm run dev                   # http://localhost:8788
```

`DEV_AUTH_EMAIL` 只在 `localhost` 或 `127.0.0.1` 有效，其他網域一律要通過 Cloudflare Access。

前端套件（Chart.js、client-zip、exifr）固定版本放在 `public/vendor/`，升級時改 `package.json` 的版本，再執行 `npm run vendor`。

## 部署

1. 建立資源（先執行 `npx wrangler login`）：
   ```bash
   npx wrangler d1 create lumifarm-farm-log      # 把 database_id 填進 wrangler.toml 和 worker-backup/wrangler.toml
   npx wrangler r2 bucket create lumifarm-farm-log
   npx wrangler d1 migrations apply lumifarm-farm-log --remote
   ```
2. Cloudflare 後台 → Workers & Pages → 建立 Pages 專案 `lumifarm-farm-log`，連到這個 repo。建置指令填 `npm ci --omit=dev`（只安裝執行時需要的 `jose`），輸出目錄填 `public`。D1 和 R2 的綁定會從 `wrangler.toml` 讀取。
3. 自訂網域：加上 `log.lumifarm.org`。
4. Cloudflare Zero Trust → Access → Applications → 新增 Self-hosted application：
   - 網域：`log.lumifarm.org`、`lumifarm-farm-log.pages.dev`、`*.lumifarm-farm-log.pages.dev`（三個都要，否則可以從 pages.dev 繞過登入）
   - 登入方式：Google
   - Policy：Allow，Include → Emails，填入兩位成員的 Email
   - 把 team domain（例如 `xxx.cloudflareaccess.com`）和 Application Audience (AUD) tag 填進 `wrangler.toml` 的 `[vars]`
5. 新增成員（在自己的終端機執行，Email 和名字不要寫進任何檔案）：
   ```bash
   npx wrangler d1 execute lumifarm-farm-log --remote --command "INSERT INTO members (id, email, display_name) VALUES ('m_1', '<email>', '<名字>')"
   ```
6. 部署備份 Worker：`cd worker-backup && npx wrangler deploy`

## 資料規則

- 欄位建立後不能刪除，只能隱藏；數字欄位的單位和選項只能新增。這樣舊紀錄才不會壞掉。
- 修改紀錄時，舊版本會存進 `record_revisions`；刪除只做標記，不會真正刪掉。
- 人時 = 工時 ×（參與成員數 + 其他幫忙人數）。
- 每位成員第一次登入要先看完填寫說明並按確認（存在 `members.guide_ack_at`），之前伺服器會拒絕所有新增與修改。說明內容在 `public/js/views/guide.js`。
- 新增成員要做兩件事：Cloudflare Access 的「成員」原則加上 Email，以及 `members` 表新增一筆（指令見上方部署第 5 步）。
