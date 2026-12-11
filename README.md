# ngoc-cua-gold
Cron Worker (every 30 min) that reads the "Bảng Giá Vàng" table on ngoccuanhabe.com, stores a D1 row only when a price changes, and serves a chart page at ngoccuanhabe.duyet.net.

Deploy (needs CLOUDFLARE_API_TOKEN with Workers Scripts, D1 and Zone/DNS edit for duyet.net):
    npm i && npx wrangler deploy
The D1 schema is already applied (migrations/0001_init.sql). Tests: node test/parse.test.mjs
