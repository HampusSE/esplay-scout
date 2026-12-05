CREATE TABLE IF NOT EXISTS analysis_jobs (
 match_id TEXT PRIMARY KEY,
 map TEXT NOT NULL,
 players TEXT NOT NULL,
 requested_by TEXT NOT NULL REFERENCES members(id),
 status TEXT NOT NULL,
 lease_hash TEXT,
 source_cipher TEXT,
 slot INTEGER UNIQUE,
 expires_at INTEGER NOT NULL,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 reason TEXT
);
CREATE INDEX IF NOT EXISTS analysis_member_date ON analysis_jobs(requested_by, created_at);
CREATE TABLE IF NOT EXISTS analysis_service (
 id INTEGER PRIMARY KEY CHECK(id=1),
 last_seen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS analysis_requests (
 id TEXT PRIMARY KEY,
 member_id TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS analysis_request_day ON analysis_requests(created_at, member_id);
