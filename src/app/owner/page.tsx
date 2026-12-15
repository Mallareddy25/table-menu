import Link from "next/link";
import { accessFor } from "@/lib/access";
import SalesSummary from "./sales/SalesSummary";
import { Suspense } from "react";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { requireOwner } from "@/lib/owner-session";
import { signOut } from "./actions";
import styles from "./dashboard.module.css";

interface DashboardCounts extends RowDataPacket {
  available: number;
  sold_out: number;
  table_count: number;
}

interface SoldOutDish extends RowDataPacket {
  id: number;
  name: string;
}

async function Dashboard() {
  const owner = await requireOwner();
  const restaurantId = owner.restaurant_id;
  const access = await accessFor(restaurantId);

  const [[counts], [soldOutDishes]] = await Promise.all([
    db.execute<DashboardCounts[]>(
      `SELECT
         COUNT(CASE WHEN (is_available = 1 OR available_after<=UTC_TIMESTAMP()) THEN 1 END) AS available,
         COUNT(CASE WHEN is_available = 0 AND (available_after IS NULL OR available_after>UTC_TIMESTAMP()) THEN 1 END) AS sold_out,
         (SELECT COUNT(*) FROM dining_tables WHERE restaurant_id = ?) AS table_count
       FROM menu_items
       WHERE restaurant_id = ?`,
      [restaurantId, restaurantId],
    ),
    db.execute<SoldOutDish[]>(
      `SELECT id, name
       FROM menu_items
       WHERE restaurant_id = ? AND is_available = 0 AND (available_after IS NULL OR available_after>UTC_TIMESTAMP())
       ORDER BY name`,
      [restaurantId],
    ),
  ]);

  const [[news]]=await db.query<RowDataPacket[]>("SELECT message FROM platform_news WHERE id=1");
  const { available, sold_out, table_count } = counts[0];

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <p>Owner dashboard</p>
        <h1>{owner.restaurant_name}</h1>
      </header>
      {news?.message && <aside className={styles.panel} style={{overflowWrap:"anywhere"}}>{news.message}</aside>}

      <SalesSummary restaurantId={restaurantId} />

      <section aria-labelledby="overview-title">
        <h2 id="overview-title" className={styles.heading}>
          Restaurant overview
        </h2>

        <dl className={styles.stats}>
          <div className={styles.stat}>
            <dt>Available dishes</dt>
            <dd>{available}</dd>
          </div>

          <div className={styles.stat}>
            <dt>Sold-out dishes</dt>
            <dd>{sold_out}</dd>
          </div>

          <div className={styles.stat}>
            <dt>Tables with QR codes</dt>
            <dd>{table_count}</dd>
          </div>
        </dl>
      </section>

      <section className={styles.panel} aria-labelledby="availability-title">
        <h2 id="availability-title" className={styles.panelTitle}>
          Menu availability
        </h2>

        {soldOutDishes.length > 0 ? (
          <>
            <p>These dishes are currently hidden from the customer menu.</p>
            <ul className={styles.dishList}>
              {soldOutDishes.map((dish) => (
                <li key={dish.id}>{dish.name}</li>
              ))}
            </ul>
          </>
        ) : available > 0 ? (
          <p>All your dishes are available on the customer menu.</p>
        ) : (
          <p>Open ☰ Menu → Manage menu to add your first dish.</p>
        )}
      </section>

      <div className={styles.panel}>
        <strong>{access.status}</strong>
        {!access.editable && <p>Ordering and editing are paused.</p>}
        <p><Link href="/owner/subscription" style={{ textDecoration: "underline" }}>
          {access.published ? "Review subscription and renewal" : "Publication and trial settings"}
        </Link></p>
      </div>

      <footer className={styles.account}>
        <span>Signed in as <strong>{owner.email}</strong></span>
        <form action={signOut}>
          <button type="submit" className={styles.signOut}>Sign out</button>
        </form>
      </footer>
    </main>
  );
}

export default function OwnerPage() {
  return (
    <Suspense fallback={<p className={styles.page}>Loading your dashboard…</p>}>
      <Dashboard />
    </Suspense>
  );
}