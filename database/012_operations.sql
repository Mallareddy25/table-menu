CREATE TABLE staff_accounts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  restaurant_id INT UNSIGNED NOT NULL,
  username VARCHAR(60) NOT NULL UNIQUE,
  position_name ENUM('kitchen','waiter','cashier') NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
);
CREATE TABLE staff_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  staff_id INT UNSIGNED NOT NULL,
  expires_at DATETIME NOT NULL,
  FOREIGN KEY (staff_id) REFERENCES staff_accounts(id) ON DELETE CASCADE
);
CREATE TABLE dining_visits (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  dining_table_id INT UNSIGNED NOT NULL,
  pin CHAR(6) NULL,
  failed_attempts INT NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  started_at DATETIME NOT NULL,
  closed_at DATETIME NULL,
  active_table INT UNSIGNED GENERATED ALWAYS AS (IF(closed_at IS NULL,dining_table_id,NULL)) STORED UNIQUE,
  FOREIGN KEY (dining_table_id) REFERENCES dining_tables(id)
);
ALTER TABLE dining_tables ADD managed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD waiter_called DATETIME NULL, ADD waiter_cleared DATETIME NULL;
ALTER TABLE restaurant_details ADD service_settings JSON NULL;
ALTER TABLE menu_items ADD diet ENUM('unspecified','veg','non-veg') NOT NULL DEFAULT 'unspecified',
  ADD choices JSON NULL, ADD available_after DATETIME NULL;
ALTER TABLE orders ADD visit_id INT UNSIGNED NULL, ADD instructions VARCHAR(300) NULL,
  ADD discount DECIMAL(10,2) NOT NULL DEFAULT 0, ADD service_fee DECIMAL(10,2) NOT NULL DEFAULT 0,
  ADD tax DECIMAL(10,2) NOT NULL DEFAULT 0, ADD eta_minutes INT UNSIGNED NULL,
  ADD feedback VARCHAR(600) NULL, ADD rating TINYINT UNSIGNED NULL;
ALTER TABLE orders
  ADD FOREIGN KEY (visit_id) REFERENCES dining_visits(id);
ALTER TABLE order_items ADD selection VARCHAR(300) NULL;
CREATE TABLE platform_news (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  message VARCHAR(500) NOT NULL,
  published_at DATETIME NOT NULL
);
CREATE TABLE renewal_notices (
  owner_id INT UNSIGNED NOT NULL,
  due_at BIGINT UNSIGNED NOT NULL,
  sent_at DATETIME NOT NULL,
  PRIMARY KEY (owner_id, due_at),
  FOREIGN KEY (owner_id) REFERENCES restaurant_owners(id)
);
