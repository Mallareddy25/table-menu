#!/bin/bash
mkdir -p "$HOME/table-menu-backups" || exit 1
chmod 700 "$HOME/table-menu-backups" || exit 1
set -eu
umask 077
out=$(mktemp -d "$HOME/table-menu-backups/$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX")
cd "$out"
sessions=(staff_sessions owner_sessions owner_email_checks)
admin_table=$(mysql --login-path=menu-backup -N -B table_menu -e "SHOW TABLES LIKE 'platform_admin_sessions'")
if [[ "$admin_table" == platform_admin_sessions ]]; then sessions+=(platform_admin_sessions); fi
mysqldump --login-path=menu-backup --single-transaction --quick --hex-blob \
  --no-tablespaces --set-gtid-purged=OFF --skip-add-drop-table --skip-add-locks \
  --ignore-table=table_menu.platform_admin_sessions --ignore-table=table_menu.staff_sessions --ignore-table=table_menu.owner_sessions --ignore-table=table_menu.owner_email_checks table_menu > data.sql
mysqldump --login-path=menu-backup --no-data --skip-lock-tables --no-tablespaces \
  --set-gtid-purged=OFF --skip-add-drop-table table_menu "${sessions[@]}" > sessions.sql
test -s data.sql && test -s sessions.sql || exit 1
gzip data.sql sessions.sql
gzip -t data.sql.gz sessions.sql.gz
shasum -a 256 data.sql.gz sessions.sql.gz > SHA256SUMS
shasum -a 256 -c SHA256SUMS
echo "$out"
