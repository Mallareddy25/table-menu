CREATE TABLE IF NOT EXISTS sales (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  restaurant_id INT UNSIGNED NOT NULL,
  receipt_key CHAR(36) NOT NULL,
  payment_method ENUM('cash', 'upi') NOT NULL,
  paid_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  UNIQUE KEY unique_restaurant_receipt (restaurant_id, receipt_key),
  INDEX sales_by_restaurant_date (restaurant_id, paid_at),

  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
);

CREATE TABLE IF NOT EXISTS sale_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sale_id BIGINT UNSIGNED NOT NULL,
  menu_item_id INT UNSIGNED NOT NULL,
  dish_name VARCHAR(100) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price DECIMAL(10, 2) NOT NULL,

  CHECK (quantity > 0),
  CHECK (unit_price >= 0),
  FOREIGN KEY (sale_id) REFERENCES sales(id)
);