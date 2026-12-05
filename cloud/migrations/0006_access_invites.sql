CREATE TABLE IF NOT EXISTS access_invites (
 code_hash TEXT PRIMARY KEY,
 expires_at INTEGER NOT NULL,
 used_by TEXT UNIQUE REFERENCES members(id)
);
