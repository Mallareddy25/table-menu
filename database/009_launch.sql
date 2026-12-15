-- Existing restaurants without an enrollment remain on their free pilot.
CREATE TABLE IF NOT EXISTS restaurant_access (
  restaurant_id INT UNSIGNED PRIMARY KEY,
  activation ENUM('pending','active','suspended') NOT NULL DEFAULT 'pending',
  pilot BOOLEAN NOT NULL DEFAULT FALSE,
  published_at DATETIME NULL,
  paid_until DATETIME NULL,
  cancelled_at DATETIME NULL,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS subscription_payments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  restaurant_id INT UNSIGNED NOT NULL,
  reference_no VARCHAR(40) CHARACTER SET ascii NOT NULL,
  term ENUM('monthly','yearly') NOT NULL,
  amount INT UNSIGNED NOT NULL,
  state ENUM('pending','confirmed','rejected','withdrawn') NOT NULL DEFAULT 'pending',
  submitted_at DATETIME NOT NULL,
  reviewed_at DATETIME NULL,
  pending_restaurant INT UNSIGNED GENERATED ALWAYS AS
    (IF(state='pending',restaurant_id,NULL)) STORED UNIQUE,
  accepted_reference VARCHAR(40) CHARACTER SET ascii GENERATED ALWAYS AS
    (IF(state='confirmed',reference_no,NULL)) STORED UNIQUE,
  INDEX (restaurant_id,submitted_at),
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
);

CREATE TABLE IF NOT EXISTS owner_email_checks (
  email_hash CHAR(64) CHARACTER SET ascii NOT NULL,
  purpose ENUM('verify','reset') NOT NULL,
  code_hash CHAR(64) CHARACTER SET ascii NOT NULL,
  sent_at DATETIME NOT NULL,
  PRIMARY KEY (email_hash,purpose)
);

CREATE TABLE IF NOT EXISTS verified_owners (
  owner_id INT UNSIGNED PRIMARY KEY,
  verified_at DATETIME NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES restaurant_owners(id) ON DELETE CASCADE
);
