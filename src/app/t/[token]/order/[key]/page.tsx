import { PrintBill, Split } from "@/app/owner/BoardTools";
import { feedback } from "./feedback";
import ui from "@/app/owner/operations.module.css";
import { validReviewLink } from "@/lib/google-review";
import UpiPayment from "./UpiPayment";
import { qrImage, upiPayee } from "@/lib/upi";
import { createHash } from "node:crypto";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { OrderRefresh } from "@/app/OrderRefresh";
import dashboard from "@/app/owner/dashboard.module.css";
import styles from "@/app/owner/orders/orders.module.css";

export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };

type Props = { params: Promise<{ token: string; key: string }> };

interface BillRow extends RowDataPacket {
  id: string;
  restaurant: string;
  upi_uri: string | null;
  google_review_url: string | null;
  table_number: number;
  status: string;
  payment_status: string;
  payment_method: string | null;
  total: string;
  selection:string|null;
  instructions:string|null;
  eta_minutes:number|null;
  visit_id:number|null;
  discount:string;
  service_fee:string;
  tax:string;
  rating:number|null;
  dish_name: string;
  quantity: number;
  unit_price: string;
  line_total: string;
}

async function Bill({ params }: Props) {
  const { token, key } = await params;
  if (!/^[a-f0-9]{64}$/.test(key) || !/^[a-f0-9-]{36}$/i.test(token)) notFound();

  const [items] = await db.execute<BillRow[]>(
    `SELECT CAST(o.id AS CHAR) AS id, r.name AS restaurant, t.table_number, d.upi_uri, d.google_review_url,
            o.status, o.payment_status, o.payment_method, o.total,
            o.eta_minutes,o.instructions,o.visit_id,o.discount,o.tax,o.service_fee,o.rating,i.selection,
            i.dish_name, i.unit_price, i.quantity, i.line_total
     FROM orders o
     JOIN dining_tables t ON t.id = o.dining_table_id AND t.restaurant_id = o.restaurant_id
     JOIN restaurants r ON r.id = o.restaurant_id
     LEFT JOIN restaurant_details d ON d.restaurant_id = o.restaurant_id
     JOIN order_items i ON i.order_id = o.id
     WHERE o.tracking_hash = ? AND t.qr_token = ?
     ORDER BY i.id`,
    [createHash("sha256").update(key).digest(), token],
  );
  const order = items[0];
  if (!order) notFound();
  const steps=["new","accepted","preparing","ready","served"];
  const payee = order.upi_uri && upiPayee(order.upi_uri);

  return (
    <main className={dashboard.page}>
      <header className={dashboard.header}>
        <p>{order.restaurant} · Table {order.table_number}</p>
        <h1>Order #{order.id}</h1>
      </header>
      <section className={dashboard.panel}>
        <div className={styles.row}>
          <h2 className={dashboard.panelTitle}>Order status</h2>
          <strong role="status" className={styles.status} data-status={order.status}>
            {order.status === "new" ? "Received" : order.status}
          </strong>
        </div>
        {order.status!=="cancelled" && <ol className={styles.timeline}>
          {steps.map((state,i)=><li key={state} data-done={i<=steps.indexOf(order.status)} aria-current={order.status===state?"step":undefined}>{state==="new"?"Received":state}</li>)}
        </ol>}
        {!!order.eta_minutes && ["new","accepted","preparing"].includes(order.status) && <p>Estimated preparation · {order.eta_minutes} minutes</p>}
        {order.instructions && <p>Instructions · {order.instructions}</p>}
        {order.visit_id && <p>Session #{order.visit_id} · Ask staff for the combined bill.</p>}
        <ul className={styles.items}>
          {items.map((item, index) => (
            <li className={styles.row} key={index}>
              <span>{item.quantity} × {item.dish_name}{item.selection?" · "+item.selection:""} at ₹{item.unit_price}</span>
              <span>₹{item.line_total}</span>
            </li>
          ))}
          {Number(order.discount)>0 && <li className={styles.row}>Discount <span>−₹{order.discount}</span></li>}
          {Number(order.service_fee)>0 && <li className={styles.row}>Service <span>₹{order.service_fee}</span></li>}
          {Number(order.tax)>0 && <li className={styles.row}>Tax / GST <span>₹{order.tax}</span></li>}
        </ul>
        <div className={styles.row}>
          <strong>Total ₹{order.total}</strong>
          <span>{order.status === "cancelled" ? "No payment due" :
            order.payment_status === "paid" ? `Paid · ${order.payment_method?.toUpperCase()}` :
            "Unpaid"}</span>
        </div>
        {order.status!=="cancelled" && <div className={ui.bar}>
          <PrintBill/><Split paise={Math.round(Number(order.total)*100)}/>
        </div>}
        {!order.visit_id && order.status !== "cancelled" && order.payment_status === "unpaid" && (
          <section className={styles.toolbar} aria-label="Payment options">
            <h3>Payment options</h3>
            {order.upi_uri && payee ? (
              <UpiPayment restaurant={order.restaurant} total={order.total}
                image={await qrImage(order.upi_uri)} payee={payee} />
            ) : <p>UPI QR unavailable. Ask staff about payment.</p>}
            <p>For cash or card, pay at the counter. Staff will confirm payment here.</p>
          </section>
        )}
      </section>
      {order.status==="served" && <section className={dashboard.panel+" "+ui.noPrint}>
        <h2 className={dashboard.panelTitle}>Private feedback</h2>
        {order.rating?<p>Thanks for sharing your feedback with the restaurant.</p>:
          <form className={ui.form} action={feedback.bind(null,token,key)}>
            <label>Rate your visit<select name="rating" required defaultValue=""><option value="" disabled>Select a rating</option>
              {[5,4,3,2,1].map(n=><option value={n} key={n}>{n} / 5</option>)}</select></label>
            <label>Comments (optional)<textarea name="feedback" maxLength={600}/></label>
            <button>Send to restaurant</button>
          </form>}
      </section>}
      {order.status === "served" && order.google_review_url && validReviewLink(order.google_review_url) && (
        <section className={dashboard.panel+" "+ui.noPrint} aria-labelledby="review-title">
          <h2 id="review-title" className={dashboard.panelTitle}>How was your visit?</h2>
          <p>Share your experience at {order.restaurant} on Google.</p>
          <a href={order.google_review_url} target="_blank" rel="noopener noreferrer"
            className={styles.button} style={{ display: "inline-flex", alignItems: "center", marginTop: 12 }}>
            Leave a Google review ↗
          </a>
        </section>
      )}
      <div className={styles.toolbar}>
        <Link href={`/t/${token}`}>← Back to menu</Link>
        <OrderRefresh className={styles.button} />
      </div>
    </main>
  );
}

export default function OrderPage(props: Props) {
  return <Suspense fallback={<p>Loading your order…</p>}><Bill params={props.params} /></Suspense>;
}
