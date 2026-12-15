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

## Docker on your Mac

With Docker Desktop running, use `bash docker/setup.sh` from the repository. The first run creates random passwords in .env.docker and initializes an independent MySQL volume with the schema and numbered migrations. Keep .env.docker private and preserve it with your encrypted backups. The app does not copy your Mac database or .env.local. Later starts reuse the volume. Apply future migrations individually after backing up. Never use down -v with data you need.

1. Open http://localhost:3080/owner/register and use a test address such as owner@example.test. Find the code at http://localhost:8025. Mailpit keeps the test email on this Mac. Anyone with local access can read it. Only use dummy accounts.
2. To designate your verified test owner as the Docker administrator, run the commands below from the project with Node dependencies installed. Use the address you registered. This replaces any previous Docker administrator and prompts for a separate password.

```sh
npm run admin:password -- --docker owner@example.test
docker compose --env-file .env.docker -f compose.yaml -f docker/local.yaml up -d --wait
```

3. Open http://localhost:3080/admin/login and activate the restaurant. Complete your profile, add a dish and a table, then publish in Subscription. Open the QR link on this Mac. Local URLs and the test inbox are restricted to this computer.
4. Stop with `docker compose --env-file .env.docker -f compose.yaml -f docker/local.yaml stop`. Start again with `bash docker/setup.sh`.

### Separate cloud server

Use a dedicated server with Docker Compose 2.24.4 or newer. Keep MySQL private. Point a DNS hostname at the server and allow inbound web traffic on TCP 80 and 443. On that server create a private .env.docker with independent random MYSQL_ROOT_PASSWORD and DB_PASSWORD values (generate each with openssl rand -hex 32), SITE_DOMAIN (hostname only) and SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD and SMTP_FROM. Use fresh SMTP credentials. Run the following from the checkout.

```sh
docker compose --env-file .env.docker -f compose.yaml -f docker/server.yaml up --build --wait
```

Caddy handles HTTPS. The server overlay excludes the local inbox. Register a verified owner, then run the Docker admin command above on the server and repeat the server compose command to load the credentials. Test HTTPS, email and backups before opening ordering. Use the backup guide with the Docker database as the source. A volume alone is not a backup. The server setup is separate from the Netlify deployment.

## TiDB Cloud on Netlify

Use a MySQL-compatible TiDB instance. Keep setup credentials in a private, Git-ignored .env.tidb file with DB_HOST, DB_PORT, DB_USER, DB_PASSWORD and DB_NAME. Run `node scripts/check-tidb.mjs` for a read-only table inventory. A fresh database uses schema.sql and the numbered migrations in filename order. Never replay migrations against a populated database.

Use a separate SQL user with SELECT, INSERT, UPDATE and DELETE on table_menu only for Netlify production. Configure its DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, DB_SSL=true and the public HTTPS MENU_BASE_URL. Configure fresh SMTP credentials and the administrator settings separately. Keep Docker test mail disabled. Deploy from a clean Git checkout and prefer a Linux build on Netlify (`netlify deploy --remote --prod`) so native dependencies match the server. Verify a database-backed login action after each deployment.
