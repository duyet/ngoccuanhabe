-- which extractor produced the last check: 'firecrawl' or 'site' (own parser); NULL when both failed
ALTER TABLE status ADD COLUMN source TEXT;

-- people whose purchases can be looked up with ?code=. Holder and purchase rows are private:
-- seed them straight into D1 (wrangler d1 execute --remote), never commit them.
CREATE TABLE IF NOT EXISTS holders (
  code TEXT PRIMARY KEY,        -- lowercase, matched case-insensitively
  name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL REFERENCES holders(code),
  bought_at TEXT NOT NULL,      -- YYYY-MM-DD (ICT), or YYYY-MM when only the month is known
  kind TEXT NOT NULL CHECK (kind IN ('nt','y980','k18','k10')),
  weight_phan REAL NOT NULL,    -- weight of one piece in phân (1 chỉ = 10 phân)
  qty INTEGER NOT NULL DEFAULT 1,
  price INTEGER NOT NULL,       -- buy price, VNĐ/chỉ
  fee INTEGER NOT NULL DEFAULT 0, -- phí gia công per piece (e.g. 15.000 for 1–2 phân 9999)
  note TEXT
);
CREATE INDEX IF NOT EXISTS idx_purchases_code ON purchases(code);
