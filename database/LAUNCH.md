# Owner accounts and subscriptions

For a database already migrated through 008, back up first using RECOVERY.md. Run database/009_launch.sql once with the target table_menu database selected. The migration creates four tables and leaves existing restaurants in the free pilot. No background job is required for expiry. UTC timestamps are checked at request time and displayed in India time.

## Private configuration

Add these keys in .env.local and restart the app. Replace the examples with your own values. Keep credentials out of Git and chat. Use your SMTP provider’s approved sender and SMTP password. Port 587 requires STARTTLS and 465 uses implicit TLS.

```dotenv
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=your-mailbox
SMTP_PASSWORD=your-smtp-password
SMTP_FROM=verified-sender@example.com
PLATFORM_UPI_ID=your-platform-payee@bank
```

Leave PLATFORM_UPI_ID unset until ready to accept manual renewals. It is displayed to owners and is separate from each restaurant’s customer QR. No bank, gateway or auto-debit is connected.

## Checks before opening registration

1. Use /owner/register and request a code. Enter the same address in both email fields. Apply migrations 010 and 011 after 009. Six-digit codes allow five attempts, are single-use, expire in 15 minutes, and can be requested once a minute per address and purpose. Check real inbox placement and SMTP limits. Set provider quotas and monitor abuse before broad public exposure. The per-address cooldown cannot stop requests to many different addresses.
2. Check /owner/recover in a separate browser. Reset requires a fresh reset code. Confirm the old password and previous sessions no longer work. Admin password management stays separate.
3. Create a dish and table. In /admin activate the new restaurant. Only verified owners can publish through /owner/subscription. The first publication starts a one-time 14-day trial. Existing pilots can keep their current QR menu live without enrolling. Verification is required to switch to the trial.
4. For a manual renewal, compare the submitted reference, amount and recipient with an actual settled credit in the platform account before confirming in /admin. The owner can withdraw pending requests. A confirmed reference is unique. Confirmation adds a calendar month or year to the later of the current term end and the confirmation time. Rejection adds no time.
5. Cancellation keeps the remaining term, removes grace and withdraws pending requests. A later confirmed renewal resumes access. Ordinary expiry grants three days of grace, then menu editing and new orders pause. Existing orders can still be settled. Suspension hides the public menu and blocks edits, new orders and staff payment/status changes. Restoration preserves original subscription dates.
6. Keep /owner/orders visible. The banner shows the count of new orders and the latest table. Verify questionable orders with customers before preparation. The five-orders-per-minute table limit applies to everyone sharing that QR. A copied link can be used remotely.

## Restaurant operations (012)

Start from a database migrated through 011. Stop the local app during migration. Take and verify a backup using the pre-012 instructions in RECOVERY.md. Confirm the selected database and use a MySQL account with schema migration privileges. Replace YOUR_DB_USER with the actual username.

```sh
mysql -u YOUR_DB_USER -p table_menu -e "SELECT DATABASE(); SHOW TABLES LIKE 'staff_accounts';"
mysql -u YOUR_DB_USER -p table_menu < database/012_operations.sql
npm run dev
```

Apply once. If staff_accounts already exists or a previous attempt stopped midway, inspect the schema before continuing. MySQL schema changes may commit independently. Existing tables default to individual ordering. Fees and discounts start at zero. Scheduled backups remain disabled.

### Walkthrough with dummy accounts

1. In /owner/service set daily IST hours, image links, preparation time and optional charges. In /owner/prices add a variant such as Large: 80 and an extra such as Milk: 20. The variant replaces the regular price. All copies of one dish in a cart use the same options. Sold-out times take effect on the next menu load. A checkout rechecks availability.
2. Create kitchen, waiter and cashier logins in /owner/team. Use /staff/login in separate browser profiles. Sessions last eight hours. Owners can revoke accounts, including when editing is paused. Keep the kitchen screen visible and tap Enable order sound. Browsers may silence background tabs.
3. Open a session in /owner/visits before placing new orders. Tell guests the PIN in person. Previous individual orders stay separate. A photographed QR or shared PIN cannot prove physical presence. Staff should verify suspicious orders.
4. On a phone scan the QR, test language and dark mode, request a waiter and add an order with a note. Apply a coupon if configured. Check saved orders only on a private device. Use My orders to clear local links. Kitchen accepts and prepares, waiter serves, cashier records a verified payment. Only owners cancel. Combine two served tickets and check the split, printed receipt and PDF. Splitting calculates shares only. A closed session requires a new PIN until the owner returns to individual orders.
5. Check the private rating in /owner/feedback and paid totals in /owner/sales. Reports use payment time in IST. Combined settlement counts the underlying paid orders once each. Verify another restaurant cannot see those orders.
6. In /admin review subscription receipts, activity and upcoming dates. Announcements reach all owner dashboards. A confirmed reminder sends one email per verified account and due date within seven days of expiry. No automatic mailing is installed. MRR estimates use the most recent confirmed plan, including when a renewal is submitted early. Last order activity reflects order updates, including payments and feedback.

## Independent platform administrator

For a separate cloud administrator, apply 013_admin_sessions.sql once and configure PLATFORM_ADMIN_EMAIL and PLATFORM_ADMIN_HASH_B64 in production. Use a unique password and store only the base64-encoded Argon2 hash on the host. Sign in at /admin/login. No restaurant record or owner registration is needed. Setting the email selects independent admin mode. Without it, existing installations still use PLATFORM_ADMIN_ACCOUNT. Changes to the password hash invalidate previous sessions. Exclude platform_admin_sessions records from backups and restore only the empty table.

For email verification, configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_FROM and SMTP_PASSWORD in production. Keep credentials in private configuration. Revoke previously disclosed app passwords. Verify delivery and recovery with an address you control before opening registration.
