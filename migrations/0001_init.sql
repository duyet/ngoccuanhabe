CREATE TABLE IF NOT EXISTS readings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_at TEXT NOT NULL,        -- "Cập Nhật Ngày" from the shop, ISO with +07:00
  checked_at TEXT NOT NULL,     -- when the Worker saw it (UTC ISO)
  nt_buy INTEGER NOT NULL, nt_sell INTEGER NOT NULL,     -- Nhẫn Trơn 9999
  y980_buy INTEGER NOT NULL, y980_sell INTEGER NOT NULL, -- Vàng Y 980
  k18_buy INTEGER NOT NULL, k18_sell INTEGER NOT NULL,   -- Vàng Tây 18K
  k10_buy INTEGER NOT NULL, k10_sell INTEGER NOT NULL    -- Vàng Trắng 10K
);
CREATE INDEX IF NOT EXISTS idx_readings_site_at ON readings(site_at);
CREATE TABLE IF NOT EXISTS status (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  checked_at TEXT NOT NULL,
  visible INTEGER NOT NULL,
  site_at TEXT,
  fail_count INTEGER NOT NULL DEFAULT 0,
  note TEXT
);
