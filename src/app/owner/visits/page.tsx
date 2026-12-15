import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { requireService } from "@/lib/owner-session";
import { tableAction } from "./actions";
import { OrderRefresh } from "../../OrderRefresh";
import { PrintBill, Split } from "../BoardTools";
import ui from "../operations.module.css";
import styles from "../dashboard.module.css";

type Props={searchParams:Promise<{error?:string;receipt?:string}>};
async function Visits({searchParams}:Props) {
  const user=await requireService();
  if(user.role==="kitchen") redirect("/staff");
  const owner=user.role==="owner";
  const {error,receipt}=await searchParams;
  if(receipt && !/^[1-9]\d{0,9}$/.test(receipt)) return <p>Invalid bill.</p>;
  const visitFilter=receipt ? "v.id=?"+(user.role==="waiter"?" AND v.closed_at IS NULL":"") : "v.closed_at IS NULL";
  const path=owner?"/owner/visits":"/staff/visits";
  const [tables]=await db.execute<RowDataPacket[]>(
    `SELECT t.id,t.table_number,t.managed,t.waiter_called,v.id visit,v.pin,v.closed_at
     FROM dining_tables t LEFT JOIN dining_visits v ON v.dining_table_id=t.id AND ${visitFilter}
     WHERE t.restaurant_id=? ${receipt?"AND v.id IS NOT NULL":""} ORDER BY t.table_number`,
    receipt?[Number(receipt)||0,user.restaurant_id]:[user.restaurant_id]);
  const [lines]=await db.execute<RowDataPacket[]>(
    `SELECT v.id visit, o.id,o.status,o.total,o.payment_status,o.payment_method,o.discount,o.service_fee,o.tax,
     i.dish_name,i.selection,i.quantity,i.line_total FROM dining_visits v JOIN orders o
     ON o.visit_id=v.id AND o.dining_table_id=v.dining_table_id JOIN order_items i ON i.order_id=o.id
     WHERE o.restaurant_id=? AND o.status<>'cancelled' AND ${visitFilter} ORDER BY o.id,i.id`,
    receipt?[user.restaurant_id,Number(receipt)||0]:[user.restaurant_id]);
  return <main className={styles.page}>
    <header className={styles.header}><p>{user.restaurant_name}</p><h1>{receipt?"Table bill":"Table sessions"}</h1></header>
    <div className={ui.bar}><Link className={ui.link} href={receipt?path:owner?"/owner/orders":"/staff"}>← {receipt?"Sessions":"Orders"}</Link>
      {receipt?<PrintBill/>:<OrderRefresh className={ui.action}/>}</div>
    {!receipt && <p>Open a session for a fresh PIN and one combined bill. After closing, new orders wait for the next session. Individual ordering needs no PIN.</p>}
    {error && <p className={ui.note}>Could not complete the action. Check access, order status and the latest balance.</p>}
    {!tables.length && <p className={styles.panel}>No matching tables.</p>}
    {tables.map(t=>{
      const items=lines.filter(i=>i.visit===t.visit);
      const orders=Array.from(new Map(items.map(i=>[i.id,i])).values());
      const balance=orders.reduce((n,o)=>n+(o.payment_status==="paid"?0:Math.round(Number(o.total)*100)),0);
      const total=orders.reduce((n,o)=>n+Math.round(Number(o.total)*100),0);
      return <article className={styles.panel} key={t.id}>
        <h2 className={styles.panelTitle}>Table {t.table_number}{t.visit?` · Session #${t.visit}`:t.managed?" · Closed":" · Individual orders"}</h2>
        {t.waiter_called && !receipt && <form action={tableAction} className={ui.bar}>
          <input type="hidden" name="table" value={t.id}/><strong>Waiter requested</strong><button name="intent" value="respond">Acknowledge</button>
        </form>}
        {t.pin && !receipt && <p className={ui.note}>Guest PIN · {t.pin}</p>}
        {orders.map(o=><section key={o.id} className={ui.group}>
          <strong>Order #{o.id} · {o.status}</strong>
          {items.filter(i=>i.id===o.id).map((i,n)=><div className={ui.row} key={n}><span>{i.quantity} × {i.dish_name} {i.selection}</span>₹{i.line_total}</div>)}
          <p>Discount −₹{o.discount} · Service ₹{o.service_fee} · Tax ₹{o.tax}</p>
          <strong>₹{o.total} · {o.payment_method || o.payment_status}</strong>
        </section>)}
        {t.visit && <div className={ui.group}>
          <strong>Total ₹{(total/100).toFixed(2)} · Due ₹{(balance/100).toFixed(2)}</strong>
          {balance>0 && <Split paise={balance}/>}
          {!receipt && <Link className={ui.link} href={path+"?receipt="+t.visit}>View and print bill</Link>}
        </div>}
        {!receipt && <form action={tableAction} className={ui.bar}>
          <input type="hidden" name="table" value={t.id}/>
          <input type="hidden" name="visit" value={t.visit??""}/>
          {!t.visit ? <>
            <button name="intent" value="open">Open PIN session</button>
            {owner && !!t.managed && <button name="intent" value="individual">Return to individual orders</button>}
          </> : orders.some(o=>o.status!=="served") ? <p>Serve or cancel outstanding orders before settlement.</p> :
            orders.every(o=>o.payment_status==="paid")?<button name="intent" value="close">Close session</button> :
            user.role==="waiter"?<p>Ask a cashier to settle the bill.</p>:<>
              <input type="hidden" name="balance" value={balance}/>
              <select name="method" aria-label="Payment method" required defaultValue=""><option value="" disabled>Payment method</option>
                {["cash","card","upi","other"].map(m=><option key={m} value={m}>{m.toUpperCase()}</option>)}</select>
              <label><input type="checkbox" name="received" value="yes" required/> Received ₹{(balance/100).toFixed(2)}</label>
              <button name="intent" value="settle">Mark paid & close</button>
            </>}
        </form>}
      </article>;
    })}
  </main>;
}
export default function Page(props:Props){return <Suspense fallback={<p>Loading tables…</p>}><Visits {...props}/></Suspense>}
