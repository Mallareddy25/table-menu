USE table_menu;

CREATE TABLE IF NOT EXISTS owner_sessions (
    token_hash CHAR(64) PRIMARY KEY,
    owner_id INT UNSIGNED NOT NULL,
    expires_at DATETIME NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES restaurant_owners(id) ON DELETE CASCADE
);
