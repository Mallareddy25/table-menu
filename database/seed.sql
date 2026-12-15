USE table_menu;

START TRANSACTION;

INSERT INTO restaurants (name, slug)
VALUES ('Tiffin House', 'tiffin-house');

SET @tiffin_id = LAST_INSERT_ID();

INSERT INTO restaurants (name, slug)
VALUES ('Ujire Café', 'ujire-cafe');

SET @cafe_id = LAST_INSERT_ID();

INSERT INTO dining_tables (restaurant_id, table_number, qr_token)
VALUES
    (@tiffin_id, 1, UUID()),
    (@tiffin_id, 2, UUID()),
    (@cafe_id, 1, UUID());

INSERT INTO menu_items
    (restaurant_id, name, description, category, price)
VALUES
    (@tiffin_id, 'Masala Dosa',
     'Crisp dosa filled with potato palya.', 'Tiffin', 85.00),

    (@tiffin_id, 'Idli Sambar',
     'Steamed idlis served with sambar and chutney.', 'Tiffin', 55.00),

    (@cafe_id, 'Cold Coffee',
     'Chilled coffee blended with milk.', 'Beverages', 90.00),

    (@cafe_id, 'Veg Sandwich',
     'Grilled vegetable sandwich with green chutney.', 'Snacks', 75.00);

COMMIT;