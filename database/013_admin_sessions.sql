CREATE TABLE IF NOT EXISTS platform_admin_sessions (
  token_hash CHAR(64) CHARACTER SET ascii PRIMARY KEY,
  expires_at DATETIME NOT NULL,
  INDEX (expires_at)
);
