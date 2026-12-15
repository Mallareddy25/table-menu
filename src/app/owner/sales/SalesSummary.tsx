import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import styles from "../dashboard.module.css";

interface Summary extends RowDataPacket {
  revenue: string;
  orders: number;
}

interface Dish extends RowDataPacket {
  dish_name: string;
  units: string;
}

export default async function SalesSummary({ restaurantId, range }: { restaurantId: number; range?: {start:number;end:number;label:string} }) {
  // Use the same IST business day on every server, regardless of its local timezone.
  const midnight = "(FLOOR((UNIX_TIMESTAMP() + 19800) / 86400) * 86400 - 19800)";
  const args = range ? [restaurantId, range.start, range.end] : [restaurantId];
  const paidInRange = `o.restaurant_id = ? AND o.payment_status = 'paid'
    AND o.status <> 'cancelled'
    AND o.paid_at >= FROM_UNIXTIME(${range ? "?" : midnight}) AND o.paid_at < FROM_UNIXTIME(${range ? "?" : midnight+" + 86400"})`;

  // Aggregate orders before any item join so each bill contributes only once.
  const [[totals], [popular]] = await Promise.all([
    db.execute<Summary[]>(
      `SELECT COALESCE(SUM(o.total), 0.00) AS revenue, COUNT(*) AS orders
       FROM orders o WHERE ${paidInRange}`, args,
    ),
    db.execute<Dish[]>(
      `SELECT i.dish_name, SUM(i.quantity) AS units
       FROM orders o JOIN order_items i ON i.order_id = o.id
       WHERE ${paidInRange}
       GROUP BY i.dish_name ORDER BY units DESC, i.dish_name LIMIT 5`, args,
    ),
  ]);

  return (
    <section>
      <h2 className={styles.heading}>{range?.label ?? "Today’s sales"} · IST</h2>
      <dl className={styles.stats}>
        <div className={styles.stat}>
          <dt>Paid sales</dt>
          <dd>₹{totals[0].revenue}</dd>
        </div>
        <div className={styles.stat}>
          <dt>Paid orders</dt>
          <dd>{totals[0].orders}</dd>
        </div>
      </dl>
      <div className={styles.panel}>
        <h3 className={styles.panelTitle}>Popular dishes</h3>
        {popular.length ? (
          <ol className={styles.dishList}>
            {popular.map((dish) => <li key={dish.dish_name}>{dish.dish_name} × {dish.units}</li>)}
          </ol>
        ) : <p>No paid orders in this period.</p>}
      </div>
    </section>
  );
}
