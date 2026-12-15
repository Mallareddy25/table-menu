ALTER TABLE orders
  ADD COLUMN tracking_hash BINARY(32) NULL,
  ADD COLUMN paid_at TIMESTAMP NULL DEFAULT NULL;
ALTER TABLE orders
  ADD UNIQUE KEY unique_order_tracking (tracking_hash);
ALTER TABLE orders
  ADD KEY orders_by_payment (restaurant_id, payment_status, paid_at);
