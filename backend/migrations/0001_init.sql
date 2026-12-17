-- جدول الطلبات
CREATE TABLE IF NOT EXISTS orders (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  status      TEXT    NOT NULL DEFAULT 'new',
  name        TEXT    NOT NULL,
  phone       TEXT    NOT NULL,   -- بصيغة دولية بدون + مثل 9665XXXXXXXX
  city        TEXT    NOT NULL,
  notes       TEXT    NOT NULL DEFAULT '',
  cup_type    TEXT    NOT NULL,
  size_oz     INTEGER NOT NULL,
  color       TEXT    NOT NULL,
  lid         TEXT    NOT NULL,
  print_mode  TEXT    NOT NULL,
  qty         INTEGER,
  preview_key TEXT,
  logo_key    TEXT,
  logo_name   TEXT,
  admin_note  TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, id DESC);

-- أجهزة المشرفين المشتركة في الإشعارات
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint   TEXT PRIMARY KEY,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  email      TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
