USE table_menu;

CREATE TABLE IF NOT EXISTS restaurant_owners (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    restaurant_id INT UNSIGNED NOT NULL,
    email VARCHAR(254) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY uq_owner_email (email),

    CONSTRAINT fk_owner_restaurant
        FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
);