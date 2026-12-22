CREATE TABLE IF NOT EXISTS editions (
  path TEXT PRIMARY KEY NOT NULL,
  month TEXT NOT NULL,
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  stored_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS editions_month ON editions(month);
