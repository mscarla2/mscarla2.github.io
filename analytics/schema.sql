CREATE TABLE IF NOT EXISTS events (
  id       INTEGER PRIMARY KEY,
  ts       INTEGER NOT NULL,  -- unix seconds
  type     TEXT NOT NULL,     -- pageview | outbound | file_view | download
  path     TEXT NOT NULL,     -- page the visitor was on
  target   TEXT,              -- where a click went (non-pageview events)
  referrer TEXT,              -- external referring host, NULL for direct/internal
  source   TEXT,              -- ?utm_source= or ?ref= value, if any
  country  TEXT,
  region   TEXT,
  city     TEXT,
  device   TEXT,              -- desktop | tablet | mobile
  visitor  TEXT NOT NULL,     -- persistent random ID from the visitor's browser
  ip_hash  TEXT               -- daily-rotating hash of the sender's IP, for spotting and purging junk
);

CREATE INDEX IF NOT EXISTS idx_events_ts ON events (ts);
CREATE INDEX IF NOT EXISTS idx_events_visitor ON events (visitor);
