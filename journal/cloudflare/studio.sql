-- A working copy never shares its public projection with a draft.
CREATE TABLE IF NOT EXISTS manuscripts (
 id TEXT PRIMARY KEY, revision INTEGER NOT NULL, edited INTEGER NOT NULL,
 draft TEXT NOT NULL CHECK(json_valid(draft)), published TEXT CHECK(published IS NULL OR json_valid(published)),
 published_at INTEGER, live_revision INTEGER, removed INTEGER
);
CREATE INDEX IF NOT EXISTS manuscripts_by_date ON manuscripts(published_at DESC);
CREATE TABLE IF NOT EXISTS source_policy (
 id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, settings TEXT NOT NULL CHECK(json_valid(settings))
);
INSERT OR IGNORE INTO source_policy VALUES(1,0,'{}');
CREATE TABLE IF NOT EXISTS studio_history (
 target TEXT NOT NULL, revision INTEGER NOT NULL, stamp INTEGER NOT NULL,
 snapshot TEXT NOT NULL, PRIMARY KEY(target,revision)
);
CREATE TRIGGER IF NOT EXISTS save_article BEFORE UPDATE ON manuscripts BEGIN
 INSERT INTO studio_history VALUES(OLD.id,OLD.revision,OLD.edited,OLD.draft);
 DELETE FROM studio_history WHERE target=OLD.id AND revision<=OLD.revision-5;
END;
CREATE TRIGGER IF NOT EXISTS save_policy BEFORE UPDATE ON source_policy BEGIN
 INSERT INTO studio_history VALUES('sources',OLD.revision,unixepoch()*1000,OLD.settings);
 DELETE FROM studio_history WHERE target='sources' AND revision<=OLD.revision-10;
END;
CREATE TABLE IF NOT EXISTS operation_codes (
 binding TEXT PRIMARY KEY, proof TEXT NOT NULL, issued INTEGER NOT NULL,
 attempts INTEGER NOT NULL, consumed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS operation_recent ON operation_codes(issued);
CREATE TABLE IF NOT EXISTS operation_secret (
 id INTEGER PRIMARY KEY CHECK(id=1), salt TEXT NOT NULL, verifier TEXT NOT NULL,
 failures INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0
);
