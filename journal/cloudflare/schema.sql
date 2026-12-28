-- Local days in Asia/Shanghai. Only aggregates survive visitor cleanup.
CREATE TABLE IF NOT EXISTS daily (
  day TEXT PRIMARY KEY, pv INTEGER NOT NULL, uv INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS regions (
  day TEXT NOT NULL, country TEXT NOT NULL, pv INTEGER NOT NULL,
  PRIMARY KEY(day,country)
);
CREATE TABLE IF NOT EXISTS seen (
  day TEXT NOT NULL, visitor TEXT NOT NULL, hits INTEGER NOT NULL,
  PRIMARY KEY(day,visitor)
);
CREATE TRIGGER IF NOT EXISTS new_reader AFTER INSERT ON seen BEGIN
  INSERT INTO daily VALUES (NEW.day,1,1)
  ON CONFLICT(day) DO UPDATE SET pv=pv+1, uv=uv+1;
END;
CREATE TRIGGER IF NOT EXISTS more_reads AFTER UPDATE ON seen BEGIN
  UPDATE daily SET pv=pv+1 WHERE day=NEW.day;
END;
CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY, site TEXT NOT NULL, sender TEXT NOT NULL,
  created INTEGER NOT NULL, payload TEXT NOT NULL, state TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS by_site ON applications(site,created);
CREATE INDEX IF NOT EXISTS by_sender ON applications(sender,created);
CREATE INDEX IF NOT EXISTS by_created ON applications(created);
CREATE INDEX IF NOT EXISTS outbox ON applications(state,due);

-- Daily UTC allocation for optional traffic accounting, separate from Beijing PV days.
CREATE TABLE IF NOT EXISTS visit_budget(day TEXT PRIMARY KEY, accepted INTEGER NOT NULL, ticket TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS security_windows(slot INTEGER NOT NULL, reason TEXT NOT NULL, PRIMARY KEY(slot,reason));
CREATE TABLE IF NOT EXISTS partners(id TEXT PRIMARY KEY, name TEXT NOT NULL, url TEXT NOT NULL UNIQUE, logo TEXT NOT NULL, bio TEXT NOT NULL, updated INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1);
INSERT OR IGNORE INTO partners VALUES('omega','OmegaXYZ','https://omegaxyz.com/','omega.png','徐奕的技术笔记，涵盖机器学习、数学与编程。',0,1);
CREATE TABLE IF NOT EXISTS reviews(id TEXT PRIMARY KEY, result TEXT NOT NULL, stamp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ops_state(key TEXT PRIMARY KEY, value TEXT NOT NULL, stamp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS audit(stamp INTEGER NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS audit_recent ON audit(stamp);

-- Independent daily totals. Never attach these counters to a visitor or to each other.
CREATE TABLE IF NOT EXISTS traffic_sources (
 day TEXT NOT NULL, source TEXT NOT NULL, pv INTEGER NOT NULL,
 PRIMARY KEY(day,source)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS traffic_articles (
 day TEXT NOT NULL, article TEXT NOT NULL, pv INTEGER NOT NULL,
 PRIMARY KEY(day,article)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS ops_checks (
 slot INTEGER PRIMARY KEY, stamp INTEGER NOT NULL, issues TEXT NOT NULL, alerted INTEGER NOT NULL
);

-- One-way, per-hour and per-article deduplication. No visitor key on aggregates.
CREATE TABLE IF NOT EXISTS read_receipts (
 slot INTEGER NOT NULL, marker TEXT NOT NULL, ticket TEXT NOT NULL,
 PRIMARY KEY(slot,marker)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS read_hours (
 slot INTEGER NOT NULL, article TEXT NOT NULL, reads INTEGER NOT NULL,
 PRIMARY KEY(slot,article)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS reading_days (
 day TEXT PRIMARY KEY, ai INTEGER NOT NULL DEFAULT 0, finance INTEGER NOT NULL DEFAULT 0,
 reads INTEGER NOT NULL DEFAULT 0, finishes INTEGER NOT NULL DEFAULT 0,
 seconds INTEGER NOT NULL DEFAULT 0, returns INTEGER NOT NULL DEFAULT 0
);
