#!/bin/bash
set -euo pipefail
export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"
for file in /schema/schema.sql /schema/[0-9]*.sql; do
  echo "Applying ${file##*/}"
  mysql --user=root --default-character-set=utf8mb4 table_menu < "$file"
done
mysql --user=root <<'SQL'
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'menu_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `table\_menu`.* TO 'menu_app'@'%';
SQL
