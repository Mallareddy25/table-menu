import { Suspense } from "react";
import Link from "next/link";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { accessFor } from "@/lib/access";
import { requireOwner } from "@/lib/owner-session";
import { manageStaff } from "./actions";
import styles from "../dashboard.module.css";
import ui from "../operations.module.css";

type Props = { searchParams: Promise<{error?:string}> };
async function Team({searchParams}:Props) {
  const owner = await requireOwner();
  const {editable}=await accessFor(owner.restaurant_id);
  const {error} = await searchParams;
  const [rows] = await db.execute<RowDataPacket[]>("SELECT id,username,position_name FROM staff_accounts WHERE restaurant_id=? ORDER BY username",[owner.restaurant_id]);
  return <main className={styles.page}>
    <header className={styles.header}><p>{owner.restaurant_name}</p><h1>Staff accounts</h1></header>
    <section className={styles.panel}>
      <p>Kitchen staff accept and prepare orders. Waiters manage visits, handle table calls and serve food. Cashiers record payments. Only owners can change restaurant settings.</p>
      <p><Link className={ui.link} href="/staff/login">Staff sign in ↗</Link> · Use a separate device or browser profile.</p>
      {editable && <form action={manageStaff} className={ui.form}>
        <label>Unique username<input name="username" required minLength={4} maxLength={60} pattern="[A-Za-z0-9._\-]+" autoComplete="off" /></label>
        <label>Role<select name="role"><option value="kitchen">Kitchen</option><option value="waiter">Waiter</option><option value="cashier">Cashier</option></select></label>
        <label>Staff password · 12 or more characters<input type="password" name="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
        {error && <p role="alert">{error==="taken"?"Username already in use.":"Check username, role and password."}</p>}
        <button>Create account</button>
      </form>}
    </section>
    {rows.map(row=><article key={row.id} className={styles.panel}>
      <strong>{row.username} · {row.position_name}</strong>
      <details><summary>Revoke access</summary><form action={manageStaff} className={ui.form}><button name="remove" value={row.id}>Remove account and sign out all sessions</button></form></details>
    </article>)}
  </main>;
}
export default function Page(props:Props){return <Suspense fallback={<p>Loading team…</p>}><Team {...props}/></Suspense>}
