CREATE TABLE recruitment (
 id TEXT PRIMARY KEY NOT NULL,
 business TEXT NOT NULL,
 phone TEXT NOT NULL DEFAULT '',
 email TEXT NOT NULL DEFAULT '',
 website TEXT NOT NULL DEFAULT '',
 area TEXT NOT NULL DEFAULT '',
 specialty TEXT NOT NULL DEFAULT '',
 signal TEXT NOT NULL DEFAULT '',
 source TEXT NOT NULL DEFAULT '',
 priority TEXT NOT NULL DEFAULT 'Normal',
 status TEXT NOT NULL DEFAULT 'Not contacted',
 capacity INTEGER,
 followup TEXT NOT NULL DEFAULT '',
 notes TEXT NOT NULL DEFAULT '',
 updated_at TEXT NOT NULL
);
