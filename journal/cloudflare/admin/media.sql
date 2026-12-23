-- Object bytes live in a dedicated Standard R2 bucket. Only metadata goes to D1.
CREATE TABLE IF NOT EXISTS media (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL, category TEXT NOT NULL, created INTEGER NOT NULL,
 bytes INTEGER NOT NULL CHECK(bytes>0), width INTEGER NOT NULL, height INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('uploading','ready','deleting'))
);
CREATE INDEX IF NOT EXISTS media_created ON media(created DESC,id);
CREATE TABLE IF NOT EXISTS image_ops (
 day TEXT PRIMARY KEY, writes INTEGER NOT NULL, reads INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS image_check (
 id INTEGER PRIMARY KEY CHECK(id=1), checked INTEGER NOT NULL, bytes INTEGER NOT NULL,
 objects INTEGER NOT NULL, healthy INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS image_alert (
 event TEXT PRIMARY KEY, claimed INTEGER NOT NULL, sent INTEGER
);
