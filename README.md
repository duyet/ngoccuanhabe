# ngoc-cua-gold
Tracks the "Bảng Giá Vàng" table on ngoccuanhabe.com and serves a chart at https://ngoccuanhabe.duyet.net.

- Crawling runs in the `Crawler` Durable Object (SQLite, Free plan): a self-rearming alarm polls every 30 min during shop hours (07:30–12:00 and 13:30–20:00 ICT, closed Friday afternoon), hourly otherwise, and at each opening time (`src/schedule.js`). Used instead of a Cloudflare cron because the account is at the Free cron limit.
- `.github/workflows/crawl.yml` — watchdog that POSTs `/api/crawl` (re-arms the alarm; crawls only when the schedule says a check is overdue). `/api/data` also re-arms it when data is over 2 h stale.
- `.github/workflows/deploy.yml` — deploys on push to `main`. Needs repo secret `CLOUDFLARE_API_TOKEN`: fill `.env.local` (see `.env.example`), then `gh secret set -f .env.local` (Workers Scripts:Edit, D1:Edit, Zone Workers Routes/DNS:Edit for duyet.net).
- Extraction: Firecrawl JSON extraction (`maxAge: 0`) first; the own parser is the fallback when Firecrawl fails. Force the own parser with `POST /api/crawl?via=site`. Firecrawl works without a key at lower rate limits; set the `FIRECRAWL_API_KEY` Worker secret for higher ones. Readings are stored only when a price changes.
- Share image: `/og.png` (1200×630) is a Browser Run screenshot of `/og`, re-rendered by the crawler on each price change and every 3 h, stored in the Durable Object. `/` carries the `og:*` tags.
- Purchases: `/?code=a,b` shows each code's gold (one tab per code): cost incl. phí gia công, value at the shop's Mua vào price, margin chart, table. No endpoint lists codes. Holder and purchase rows are private: insert them with `wrangler d1 execute --remote`, never commit them.
- D1 schema: `migrations/` (apply with `npx wrangler d1 migrations apply ngoc-cua-gold --remote` before deploying; CI doesn't). Tests: `node test/parse.test.mjs`
