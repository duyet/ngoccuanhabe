# ngoc-cua-gold
Tracks the "Bảng Giá Vàng" table on ngoccuanhabe.com and serves a chart at https://ngoccuanhabe.duyet.net.

- `.github/workflows/crawl.yml` — every 30 min POSTs `/api/crawl` (throttled to once per 10 min). Used instead of a Cloudflare cron because the account is at the Free cron limit.
- `.github/workflows/deploy.yml` — deploys on push to `main`. Needs repo secret `CLOUDFLARE_API_TOKEN` (Workers Scripts:Edit, D1:Edit, Zone Workers Routes/DNS:Edit for duyet.net).
- D1 schema: `migrations/0001_init.sql` (already applied). Tests: `node test/parse.test.mjs`
