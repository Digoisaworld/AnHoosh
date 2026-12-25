CREATE TABLE IF NOT EXISTS anhoosh_identities (
  id UUID PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  display_name TEXT,
  picture_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS anhoosh_oauth_codes (
  code_hash TEXT PRIMARY KEY,
  identity_id UUID NOT NULL REFERENCES anhoosh_identities(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_anhoosh_oauth_codes_expiry ON anhoosh_oauth_codes(expires_at);

CREATE TABLE IF NOT EXISTS anhoosh_guest_sessions (
  identity_id UUID PRIMARY KEY REFERENCES hoosh_users(identity_id) ON DELETE CASCADE,
  ip_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_anhoosh_guest_sessions_ip_created ON anhoosh_guest_sessions(ip_hash,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_anhoosh_guest_sessions_expiry ON anhoosh_guest_sessions(expires_at);

INSERT INTO schema_migrations(version) VALUES ('004_anhoosh_identity') ON CONFLICT(version) DO NOTHING;
