ALTER TABLE match_players ADD COLUMN metrics TEXT;
CREATE INDEX IF NOT EXISTS recent_map_matches ON matches(map,played_at DESC,created_at DESC);
