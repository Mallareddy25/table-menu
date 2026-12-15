-- Read-only checks on a restored database. Compare with the backup inventory.
SELECT DATABASE() AS restored_database;
SELECT 'restaurants' AS entity, COUNT(*) AS records FROM restaurants
UNION ALL SELECT 'owners', COUNT(*) FROM restaurant_owners
UNION ALL SELECT 'verified owners', COUNT(*) FROM verified_owners
UNION ALL SELECT 'enrollments', COUNT(*) FROM restaurant_access
UNION ALL SELECT 'subscription payments', COUNT(*) FROM subscription_payments
UNION ALL SELECT 'profiles', COUNT(*) FROM restaurant_details
UNION ALL SELECT 'tables', COUNT(*) FROM dining_tables
UNION ALL SELECT 'dishes', COUNT(*) FROM menu_items
UNION ALL SELECT 'photos', COUNT(photo_webp) FROM menu_items
UNION ALL SELECT 'orders', COUNT(*) FROM orders
UNION ALL SELECT 'items', COUNT(*) FROM order_items
UNION ALL SELECT 'legacy sales', COUNT(*) FROM sales
UNION ALL SELECT 'legacy items', COUNT(*) FROM sale_items;
SELECT COUNT(*) AS paid_orders, COALESCE(SUM(total), 0) AS paid_total
FROM orders WHERE payment_status='paid';
-- All counts below should be zero.
SELECT COUNT(*) AS restored_staff_sessions FROM staff_sessions;
SELECT COUNT(*) AS restored_codes FROM owner_email_checks;
SELECT COUNT(*) AS restored_sessions FROM owner_sessions;
SELECT COUNT(*) AS orphan_owners FROM restaurant_owners a
LEFT JOIN restaurants r ON r.id=a.restaurant_id WHERE r.id IS NULL;
SELECT COUNT(*) AS invalid_tables FROM orders o
LEFT JOIN dining_tables t ON t.id=o.dining_table_id AND t.restaurant_id=o.restaurant_id
WHERE t.id IS NULL;
SELECT COUNT(*) AS inconsistent_totals FROM orders o
LEFT JOIN (SELECT order_id, SUM(line_total) AS amount FROM order_items GROUP BY order_id) i
ON i.order_id=o.id WHERE i.amount IS NULL OR i.amount-o.discount+o.service_fee+o.tax<>o.total;
SELECT COUNT(*) AS invalid_items FROM order_items i
LEFT JOIN orders o ON o.id=i.order_id
LEFT JOIN menu_items m ON m.id=i.menu_item_id AND m.restaurant_id=o.restaurant_id
WHERE o.id IS NULL OR (i.menu_item_id IS NOT NULL AND m.id IS NULL)
OR i.quantity<1 OR i.line_total<>i.quantity*i.unit_price;
