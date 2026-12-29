-- Private to the community Worker. No public list or export.
CREATE TABLE IF NOT EXISTS mail_pending (
 id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, address TEXT NOT NULL,
 topics TEXT NOT NULL, cadence TEXT NOT NULL, created INTEGER NOT NULL, network TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS pending_network ON mail_pending(network,created);
CREATE TABLE IF NOT EXISTS mail_readers (
 id TEXT PRIMARY KEY, address TEXT NOT NULL, topics TEXT NOT NULL,
 cadence TEXT NOT NULL, since INTEGER NOT NULL, stop TEXT UNIQUE NOT NULL, last TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS mail_due ON mail_readers(cadence,last,since);
CREATE TABLE IF NOT EXISTS mail_budget (
 day TEXT PRIMARY KEY, sends INTEGER NOT NULL, confirmations INTEGER NOT NULL
);
