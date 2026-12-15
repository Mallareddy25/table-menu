import { Suspense } from "react";
import type { RowDataPacket } from "mysql2";
import { requireOwner } from "@/lib/owner-session";
import { db } from "@/lib/db";
import styles from "../dashboard.module.css";

async function Feedback(){
  const owner=await requireOwner();
  const [rows]=await db.execute<RowDataPacket[]>(
    "SELECT id,rating,feedback FROM orders WHERE restaurant_id=? AND rating IS NOT NULL ORDER BY id DESC",[owner.restaurant_id]);
  return <main className={styles.page}>
    <header className={styles.header}><p>{owner.restaurant_name}</p><h1>Guest feedback</h1></header>
    {!rows.length && <p className={styles.panel}>No private feedback yet.</p>}
    {rows.map(row=><article key={row.id} className={styles.panel}>
      <strong>Order #{row.id} · {row.rating}/5</strong><p style={{overflowWrap:"anywhere"}}>{row.feedback}</p>
    </article>)}
  </main>;
}
export default function Page(){return <Suspense fallback={<p>Loading…</p>}><Feedback/></Suspense>}
