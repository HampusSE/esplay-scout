ALTER TABLE matches ADD COLUMN analysis_revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE matches ADD COLUMN updated_at TEXT;
ALTER TABLE matches ADD COLUMN update_nonce TEXT;
