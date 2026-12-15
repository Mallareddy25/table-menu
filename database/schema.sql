CREATE DATABASE IF NOT EXISTS table_menu
  CHARACTER SET utf8mb4;

USE table_menu;

CREATE TABLE restaurants (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE dining_tables (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    restaurant_id INT UNSIGNED NOT NULL,
    table_number SMALLINT UNSIGNED NOT NULL,
    qr_token CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,

    UNIQUE (restaurant_id, table_number),
    FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
);

CREATE TABLE menu_items (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    restaurant_id INT UNSIGNED NOT NULL,
    name VARCHAR(100) NOT NULL,
    description VARCHAR(255) NOT NULL DEFAULT '',
    category VARCHAR(60) NOT NULL,
    price DECIMAL(10, 2) NOT NULL,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,

    CHECK (price >= 0),
    FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
);