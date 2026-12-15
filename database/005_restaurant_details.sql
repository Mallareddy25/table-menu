CREATE TABLE IF NOT EXISTS restaurant_details (
  restaurant_id INT UNSIGNED PRIMARY KEY,
  address VARCHAR(255) NOT NULL DEFAULT '',
  phone VARCHAR(30) NOT NULL DEFAULT '',
  FOREIGN KEY (restaurant_id)
    REFERENCES restaurants(id)
    ON DELETE CASCADE
);