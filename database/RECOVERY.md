# Table Menu MySQL backup and recovery

The app uses the table_menu database. The current tables use InnoDB. Dish photos, UPI details, QR tokens, order snapshots and password hashes are in MySQL. The app code and environment settings are separate. Keep a dated copy of the matching release and store the required secrets, including the admin configuration, in a protected secret store. Never commit .env.local or a dump to Git.

## Schedule and storage

- Take a full backup every night, before schema changes and before releasing a new version. During service, take hourly snapshots if losing a day of orders would be unacceptable. For tighter targets arrange MySQL binary log archiving and test point-in-time recovery separately.
- Keep 24 hourly, 14 daily and 8 weekly recovery points. Keep an encrypted copy off the machine with separate access controls. Use an encrypted volume for the working directory too. Compression and checksums do not encrypt the data.
- Check job exit codes, timestamps, size and checksums every run. Alert on failures, missing backups or unexpected changes in size. Test a full restore monthly and before major changes. Record elapsed time and the latest restored order time.
- This is a runbook. No recurring job is installed.

## Take a backup

Use the MySQL command line tools on your Mac. Check DB_HOST, DB_PORT, DB_USER and DB_NAME in .env.local privately. The commands below assume DB_NAME is table_menu. Configure a dedicated account with read access to that schema and the metadata required by mysqldump. Replace HOST, PORT and BACKUP_USER with the actual values. The password prompt keeps credentials out of shell history. Protect ~/.mylogin.cnf since it is obfuscated and can be used to connect.

```sh
mysql_config_editor set --login-path=menu-backup --host=HOST --port=PORT --user=BACKUP_USER --password
mysql --login-path=menu-backup table_menu -e "SELECT @@hostname, @@port, DATABASE(); SHOW TABLES"
mkdir -p "$HOME/table-menu-backups"
chmod 700 "$HOME/table-menu-backups"
```

Confirm the source before proceeding. Run the following in zsh or bash. Avoid schema changes during the dump. The snapshot includes current transactional data and empty session and email code table definitions so restored login cookies and pending email codes cannot be reused. The dump omits database creation and selection statements. If a command fails, discard that incomplete recovery point and investigate before retrying. Only use sets with a complete, verified SHA256SUMS.

```sh
(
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
echo "$out"
)
```

Record the printed directory, backup time and release. Copy the entire directory to encrypted off-device storage and keep a trusted copy of the checksums separately. Record aggregate counts and paid totals near backup time for comparison. With writes in progress allow for transactions committed after the snapshot. If the schema gains views, triggers, stored routines, events or nontransactional tables, review privileges and backup options again.

## Restore drill

Use an isolated MySQL instance of a compatible version with no access to the live database. Create a separate login path named menu-drill on the restore machine using mysql_config_editor as above. Use a target user restricted to disposable restore schemas. Confirm the server identity. Never point menu-drill at the live server. Only restore trusted dumps. Do not import database/schema.sql, seed.sql or migrations into the restored copy.

From the repository root, set backup to the absolute path of the chosen directory. Use an empty target every time. The following stops on a checksum, creation or import failure. A partially imported target must stay offline.

```sh
backup="/absolute/path/to/the/backup-directory"
checks="$PWD/database/verify-restore.sql"
mysql --login-path=menu-drill -e "SELECT @@hostname, @@port, @@datadir, CURRENT_USER()"
```

After confirming that the target is isolated, run this block in the same shell.

```sh
(
set -eu
umask 077
cd "$backup"
shasum -a 256 -c SHA256SUMS
gzip -t data.sql.gz sessions.sql.gz
target="menu_restore_$(date -u +%Y%m%d%H%M%S)"
mysql --login-path=menu-drill -e "CREATE DATABASE $target CHARACTER SET utf8mb4"
set -o pipefail
gzip -dc data.sql.gz | mysql --login-path=menu-drill "$target"
gzip -dc sessions.sql.gz | mysql --login-path=menu-drill "$target"
mysql --login-path=menu-drill "$target" < "$checks"
)
```

Compare the printed database name, counts and paid totals with the inventory. All diagnostic counts after paid_total should be zero. A deleted dish can have a NULL menu_item_id and must retain its saved name and unit price. Inspect representative historical bills and photos on a private test copy. Keep emails, QR links and credentials private. Test sign-in, menu access and an order with a dummy account only on the isolated copy. Do not expose it publicly or use real payment apps. Record the result and securely retire drill copies when finished.

## Recovery after a real incident

1. Stop incoming writes and preserve the damaged database and any binary logs. Identify the last known good snapshot and agree on the acceptable data loss.
2. Restore into a new isolated database as above. Reconcile transactions since the snapshot against available logs and restaurant records, especially payments. Never assume a missing payment should be collected again.
3. Validate the restored database before switching over. Keep the original intact for rollback. Only after explicit approval configure the app to use the verified replacement, restore the matching protected configuration, restart and verify owner isolation and bill totals. Users will need to sign in again.
4. If verification fails, keep writes paused, preserve both copies and resolve discrepancies before resuming. If a dump was exposed, treat tokens, hashes and personal information as sensitive and rotate affected credentials and links.

## Repeat the automated order checks

Use a fresh private directory with a socket-only MySQL server. The following Mac example uses the installed Homebrew tools. It never reads .env.local. Do not reuse the real MySQL data directory. The test creates its own uniquely named schema, two dummy accounts and sample orders. It uses real MySQL transactions with simulated Next.js request cookies, admin checks, email delivery and redirects. It checks the trial, activation, payment, expiry and recovery flows as well as ordering.

```sh
(
set -eu
umask 077
work=$(mktemp -d /private/tmp/tablemenu.XXXXXXXX)
echo "$work"
mysqld --no-defaults --initialize-insecure --datadir="$work/data"
mysqld --no-defaults --daemonize --datadir="$work/data" --socket="$work/test.sock" \
  --pid-file="$work/test.pid" --skip-networking --mysqlx=0 --log-error="$work/test.log"
trap 'mysqladmin --no-defaults --protocol=socket --socket="$work/test.sock" -uroot shutdown' EXIT
node tests/order-safety.mjs "$work/test.sock"
)
```

The test server has no network listener and uses a passwordless local test user inside the private directory. After confirming shutdown, discard only the generated test directory. The automated suite does not replace a browser and phone walkthrough.

## Optional nightly schedule on macOS

Nothing is installed or enabled. After migration 012 configure the menu-backup login path above, confirm the destination is encrypted, and test with `bash scripts/backup.sh`. For a pre-012 backup omit both staff_sessions references from the manual dump commands above. The example in scripts/backup.cron.example runs at 02:00 local time if installed in your own crontab. Replace the example project path and confirm cron has file access. Review job output and verify a restore before relying on it. The script does not rotate or transfer files. Monitor free space and apply the retention policy separately. Treat open visit PINs as private and close old visits after disaster recovery.
