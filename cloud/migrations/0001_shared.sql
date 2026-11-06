CREATE TABLE IF NOT EXISTS members (
 id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, can_write INTEGER NOT NULL DEFAULT 0,
 revoked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS matches (
 id TEXT PRIMARY KEY, provider_id TEXT UNIQUE, analysis_version INTEGER NOT NULL,
 map TEXT NOT NULL, played_at TEXT, geometry_version TEXT NOT NULL,
 observations TEXT NOT NULL, uploaded_by TEXT NOT NULL REFERENCES members(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS match_players (
 match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
 player_id TEXT NOT NULL, map TEXT NOT NULL,
 PRIMARY KEY(match_id,player_id)
);
CREATE INDEX IF NOT EXISTS player_map ON match_players(player_id,map,match_id);
CREATE TABLE IF NOT EXISTS identities (
 esplay_id TEXT PRIMARY KEY, steam_id TEXT NOT NULL, proof_hash TEXT NOT NULL,
 uploaded_by TEXT NOT NULL REFERENCES members(id)
);
