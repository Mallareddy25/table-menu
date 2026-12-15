import { Suspense } from "react";
import { requireOwner } from "@/lib/owner-session";
import SalesSummary from "./SalesSummary";
import styles from "../dashboard.module.css";

import { db } from "@/lib/db";
import type { RowDataPacket } from "mysql2";
import { PrintBill } from "../BoardTools";
import ui from "../operations.module.css";

type Props = {searchParams: Promise<{from?:string;to?:string;period?:string}>};
function parseDay(day:string) {
  const ms = Date.parse(day + "T00:00:00Z");
  return Number.isFinite(ms) && /^20\d\d-\d\d-\d\d$/.test(day) && new Date(ms).toISOString().startsWith(day)
    ? ms / 1000 - 19800 : NaN;
}
async function Sales({searchParams}: Props) {
  const owner = await requireOwner();
  const {period,from="",to=""} = await searchParams;
  const [[row]] = await db.query<RowDataPacket[]>("SELECT FLOOR((UNIX_TIMESTAMP()+19800)/86400)*86400-19800 AS midnight");
  const today = Number(row.midnight);
  const days = period==="week" ? 7 : period==="month" ? 30 : 1;
  const range = period==="custom" ? {start:parseDay(from),end:parseDay(to)+86400,label:from+" – "+to}
    : {start:today-(days-1)*86400,end:today+86400,label:days===1?"Today’s sales":"Last "+days+" days"};
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <p>{owner.restaurant_name}</p>
        <h1>Sales</h1>
      </header>
      <form className={ui.bar}>
        <button className={ui.action} name="period" value="today">Today</button>
        <button className={ui.action} name="period" value="week">7 days</button>
        <button className={ui.action} name="period" value="month">30 days</button>
      </form>
      <form className={ui.bar}>
        <label>From <input type="date" name="from" defaultValue={from} required /></label>
        <label>Through <input type="date" name="to" defaultValue={to} required /></label>
        <button className={ui.action} name="period" value="custom">Apply</button>
      </form>
      {range.start < range.end ? <SalesSummary restaurantId={owner.restaurant_id} range={range}/> : <p>Choose a valid date range.</p>}
      <PrintBill/>
    </main>
  );
}

export default function SalesPage(props:Props) {
  return <Suspense fallback={<p>Loading sales…</p>}><Sales {...props} /></Suspense>;
}
