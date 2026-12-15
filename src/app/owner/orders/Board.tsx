import Link from "next/link";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { accessFor } from "@/lib/access";
import { requireService } from "@/lib/owner-session";
import { OrderRefresh } from "../../OrderRefresh";
import { Alerts, PrintBill, Split } from "../BoardTools";
import { signOut } from "../actions";
import { OrderControls, PaymentForm } from "./OrderControls";
import { steps, type Status } from "./workflow";
import dashboard from "../dashboard.module.css";
import ui from "../operations.module.css";
import styles from "./orders.module.css";

export type Filters = { searchParams: Promise<{ q?: string; status?: string; payment?: string; bill?:string }> };
const time = new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});

export async function Board({ searchParams, kitchen=false }: Filters & { kitchen?: boolean }) {
  const user=await requireService();
  const role=user.role;
  const cook=kitchen || role==="kitchen";
  const suspended=(await accessFor(user.restaurant_id)).activation==="suspended";
  const {q="",status="",payment="",bill=""}=await searchParams;
  const [rows]=await db.execute<RowDataPacket[]>(
    `SELECT CAST(o.id AS CHAR) id,t.table_number,o.status,o.payment_status,o.payment_method,
        o.total,o.instructions,o.visit_id,o.discount,o.tax,o.service_fee,
        UNIX_TIMESTAMP(o.created_at) created,i.dish_name,i.selection,i.quantity,i.line_total
     FROM orders o JOIN dining_tables t ON t.id=o.dining_table_id AND t.restaurant_id=o.restaurant_id
     JOIN order_items i ON i.order_id=o.id WHERE o.restaurant_id=?
     ${cook || role==="waiter" ? "AND o.status NOT IN ('served','cancelled')" : ""}
     ORDER BY o.status IN ('served','cancelled'), o.created_at ${cook?"ASC":"DESC"},o.id DESC,i.id`,
    [user.restaurant_id]);
  const [calls]=cook ? [[]] : await db.execute<RowDataPacket[]>(
    "SELECT id,table_number,waiter_called FROM dining_tables WHERE restaurant_id=? AND waiter_called IS NOT NULL",[user.restaurant_id]);
  const grouped=new Map<string,RowDataPacket[]>();
  for(const row of rows) {
    if(!grouped.has(row.id)) grouped.set(row.id,[]);
    grouped.get(row.id)!.push(row);
  }
  const groups=Array.from(grouped.values());
  if(bill && !cook && role!=="waiter") {
    const lines=grouped.get(bill);
    if(!lines || lines[0].visit_id) return <p>Bill unavailable.</p>;
    const o=lines[0];
    return <main className={dashboard.page}>
      <header className={dashboard.header}><h1>{user.restaurant_name}</h1>
        <p>Table {o.table_number} · #{o.id} · {time.format(o.created*1000)} IST</p></header>
      <section className={dashboard.panel}>
        {lines.map((i,n)=><p key={n} className={ui.row}>{i.quantity} × {i.dish_name} {i.selection} <span>₹{i.line_total}</span></p>)}
        <p>Discount −₹{o.discount} · Service ₹{o.service_fee} · Tax ₹{o.tax}</p>
        <strong>Total ₹{o.total} · {o.status==="cancelled"?"Cancelled":o.payment_status} {o.payment_method}</strong>
        {o.status!=="cancelled" && <Split paise={Math.round(Number(o.total)*100)}/>}
      </section>
      <div className={ui.bar}><Link href={role==="owner"?"/owner/orders":"/staff"}>← Orders</Link><PrintBill/></div>
    </main>;
  }
  const incoming=groups.filter(([o])=>o.status==="new");
  const needle=String(q).trim().toLowerCase();
  const visible=groups.filter(([o,...rest])=>cook || ((!status || status===o.status) && (!payment || payment===o.payment_status) &&
    [`#${o.id}`,`table ${o.table_number}`,...[o,...rest].map(i=>i.dish_name)].some(text=>text.toLowerCase().includes(needle))));
  return <main className={dashboard.page}>
    <header className={dashboard.header}>
      <p>{user.restaurant_name} · {role}</p><h1>{cook?"Kitchen":"Orders"}</h1>
    </header>
    <div className={ui.bar}>
      <Alerts ids={[...incoming.map(([o])=>o.id),...calls.map(c=>"call-"+c.id+"-"+c.waiter_called)]} />
      <OrderRefresh className={styles.button}/>
      {!cook && <Link className={ui.link} href={role==="owner"?"/owner/visits":"/staff/visits"}>Table sessions & bills</Link>}
      {role!=="owner" && <form action={signOut}><button>Sign out</button></form>}
    </div>
    {suspended && <p className={ui.note}>Restaurant suspended. Changes are paused.</p>}
    {calls.length>0 && <p className={ui.note} role="alert">Waiter requested · Tables {calls.map(c=>c.table_number).join(", ")} · Open table sessions to respond.</p>}
    <div role="status" aria-live="polite">
      {incoming.length>0 && <div className={styles.alert}>
        <strong>{incoming.length} awaiting acceptance · Table {incoming.map(([o])=>o.table_number).join(", ")}</strong>
        <small>Confirm orders with guests before preparing. QR links can be shared remotely.</small>
      </div>}
    </div>
    {!cook && <form className={ui.bar}>
      <input aria-label="Find order" placeholder="Dish, table or order number" name="q" defaultValue={q}/>
      <select name="status" aria-label="Status" defaultValue={status}><option value="">All statuses</option>
        {[...Object.keys(steps),"served","cancelled"].map(s=><option key={s}>{s}</option>)}</select>
      <select name="payment" aria-label="Payment" defaultValue={payment}><option value="">All payments</option><option>paid</option><option>unpaid</option></select>
      <button>Filter</button><a className={ui.link} href="?q=">Clear</a>
    </form>}
    {!visible.length && <p className={dashboard.panel}>{groups.length?"No matching orders.":"No orders yet."}</p>}
    <div className={cook?ui.grid:undefined}>
    {visible.map(items=>{
      const o=items[0];
      const state:Status=o.status;
      const paid=o.payment_status==="paid";
      const advance=role==="owner" || (role==="kitchen" && state!=="ready") ||
        (role==="waiter" && (state==="new" || state==="ready"));
      return <article key={o.id} className={dashboard.panel}>
        <div className={styles.row}><h2 className={dashboard.panelTitle}>Table {o.table_number} · #{o.id}</h2>
          <strong className={styles.status} data-status={state}>{state}</strong></div>
        <time>{time.format(o.created*1000)} IST</time>
        {o.instructions && <p className={ui.note}>{o.instructions}</p>}
        <ul className={styles.items}>
          {items.map((i,index)=><li key={index} className={styles.row}><span>{i.quantity} × {i.dish_name} {i.selection}</span>
            {!cook && <span>₹{i.line_total}</span>}</li>)}
        </ul>
        {!cook && <>
          <p>Discount −₹{o.discount} · Service ₹{o.service_fee} · Tax ₹{o.tax}</p>
          <strong>Total ₹{o.total}</strong>
          {o.visit_id ? <p><Link className={ui.link} href={(role==="owner"?"/owner/visits":"/staff/visits")+"?receipt="+o.visit_id}>Session #{o.visit_id} · Combined bill</Link></p> :
            role!=="waiter" && <p><Link className={ui.link} href={"?bill="+o.id}>View and print bill</Link></p>}
          {paid ? <p>Paid · {o.payment_method?.toUpperCase()}</p> :
            !suspended && !o.visit_id && (role==="owner" || role==="cashier") && state!=="cancelled" && <PaymentForm id={o.id} total={o.total}/>}
        </>}
        {advance && !suspended && state!=="served" && state!=="cancelled" &&
          <OrderControls key={state} id={o.id} status={state} paid={paid || role!=="owner"}/>}
        {role==="kitchen" && state==="ready" && <p>Waiting for pickup</p>}
      </article>;
    })}
    </div>
  </main>;
}
