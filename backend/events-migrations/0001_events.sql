CREATE TABLE events (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  poster_key TEXT UNIQUE,
  published INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE event_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

CREATE TABLE event_login_limits (
  bucket TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
