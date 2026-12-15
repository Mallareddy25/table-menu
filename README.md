# Table Menu

Multi-restaurant QR ordering with a Next.js server and MySQL. Guests order through table QR links. Owners manage menus and bills, and staff use role-specific screens.

## Local setup

1. Install Node.js 24 and MySQL 8.4 or newer. Run `npm ci`.
2. Copy `.env.example` to `.env.local` only if you have no existing configuration. Set the MySQL connection, menu base URL and email delivery settings privately.
3. For a fresh database only, apply `database/schema.sql` then every numbered SQL file in filename order, including both 006 files, selecting the table_menu database. Skip seed.sql unless you want demo records. For an existing database, back it up and apply only missing migrations.
4. Run `npm run dev`. Open /owner/register or /owner/login. Staff use /staff/login.

See [launch checks](database/LAUNCH.md) and [backup and recovery](database/RECOVERY.md). Keep administrator settings private. PLATFORM_ADMIN_ACCOUNT is the SHA-256 hex digest of the designated owner's numeric ID, a colon and the trimmed lowercase email. Run `npm run admin:password` locally to configure the separate password.

## Hosting

GitHub stores the source. Use a Node.js host with a persistent MySQL database on a private network. Set secrets through the host, build with `npm run build` and run `npm start`. Use HTTPS and set MENU_BASE_URL to the public origin before printing QR codes. Local database contents and generated QR images are excluded from Git. Keep PLATFORM_UPI_ID empty while platform payments are disabled.
