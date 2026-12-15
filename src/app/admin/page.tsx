import { Suspense } from "react";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-session";
import { accessDate, accessFor } from "@/lib/access";
import { announce, remind } from "./notices";
import ui from "../owner/operations.module.css";
import { adminSignOut } from "./actions";
import { manageRestaurant } from "./manage";
import dashboard from "../owner/dashboard.module.css";
import styles from "./directory.module.css";

export const metadata = { robots: { index: false, follow: false } };
type Props = { searchParams: Promise<{ notice?: string; q?:string; filter?:string }> };

interface Entry extends RowDataPacket {
  id: number;
  name: string;
  email: string;
  activation: "pending" | "active" | "suspended";
  payment: number | null;
  reference_no: string;
  amount: number;
  term: string;
  verified: number;
}

async function Directory({ searchParams }: Props) {
  await requireAdmin();
  const { notice,q="",filter="" } = await searchParams;
  const [entries] = await db.execute<Entry[]>(
    `SELECT r.id, r.name, o.email,o.id ownerId, UNIX_TIMESTAMP(o.created_at) registered,
       (SELECT UNIX_TIMESTAMP(MAX(updated_at)) FROM orders WHERE restaurant_id=r.id) lastOrder,
       UNIX_TIMESTAMP() clock, COALESCE(a.activation,'active') AS activation,
       v.owner_id IS NOT NULL AS verified, p.id AS payment,p.reference_no,p.amount,p.term
     FROM restaurant_owners o JOIN restaurants r ON r.id=o.restaurant_id
     LEFT JOIN restaurant_access a ON a.restaurant_id=r.id
     LEFT JOIN verified_owners v ON v.owner_id=o.id
     LEFT JOIN subscription_payments p ON p.pending_restaurant=r.id
     ORDER BY p.id IS NULL, r.name, o.email`,
  );

  const [payments]=await db.query<RowDataPacket[]>(`
    SELECT p.*,r.name,DATE_FORMAT(COALESCE(reviewed_at,submitted_at)+INTERVAL 330 MINUTE,'%Y-%m') monthKey,
      TIMESTAMPDIFF(SECOND,'1970-01-01',COALESCE(reviewed_at,submitted_at)) stamp
    FROM subscription_payments p JOIN restaurants r ON r.id=p.restaurant_id ORDER BY stamp DESC,p.id DESC`);
  const [[news]]=await db.query<RowDataPacket[]>("SELECT message FROM platform_news WHERE id=1");
  const unique=Array.from(new Map(entries.map(e=>[e.id,e])).values());
  const states=new Map(await Promise.all(unique.map(async e=>[e.id,await accessFor(e.id)] as const)));
  const due=(e:Entry)=> {
    const a=states.get(e.id)!;
    return ["Paid","Free trial"].includes(a.status) && a.end<=Number(e.clock)+604800;
  };
  const mrr=unique.reduce((sum,e)=>{
    const p=payments.find(p=>p.restaurant_id===e.id && p.state==="confirmed");
    return sum+(states.get(e.id)?.status==="Paid" && p ? Number(p.amount)/(p.term==="yearly"?12:1):0);
  },0);
  const month=(stamp:number)=>new Date((Number(stamp)+19800)*1000).toISOString().slice(0,7);
  const months=Array.from(new Set([...unique.map(e=>month(e.registered)),...payments.map(p=>String(p.monthKey))])).sort();
  const chart=months.map(m=>({m,count:unique.filter(e=>month(e.registered)<=m).length,
    sales:payments.reduce((n,p)=>n+(p.monthKey===m && p.state==="confirmed"?Number(p.amount):0),0)}));
  const peak=Math.max(1,...chart.map(c=>c.sales));
  const filters=["Active","Due within 7 days",...new Set(Array.from(states.values(),a=>a.status))];
  const matches=(e:Entry,f:string)=>!f || (f==="Active"?e.activation==="active":f==="Due within 7 days"?due(e):states.get(e.id)?.status===f);
  return (
    <main className={dashboard.page}>
      <header className={dashboard.header}>
        <p>Private · Platform admin</p>
        <h1>Restaurant directory</h1>
      </header>
      <div className={dashboard.account}>
        <form action={adminSignOut}><button className={dashboard.signOut}>Sign out of admin</button></form>
        <strong>{entries.length} owner accounts</strong>
      </div>
      {notice && <p className={dashboard.panel} role="status">{notice === "saved" ? "Changes saved." :
        notice==="sent"?"Reminder sent.":notice==="mail"?"Email unavailable. Check SMTP settings.":notice==="already"?"Reminder already requested for this date.":notice === "duplicate" ? "This reference was already confirmed. Review the request before rejecting it." :
        "This action is no longer available. Check the latest restaurant status."}</p>}
      <section className={dashboard.panel}>
        <h2 className={dashboard.panelTitle}>{unique.length} restaurants · Estimated MRR ₹{mrr.toFixed(2)}</h2>
        <p>Latest confirmed plan per active paid restaurant, annual plans divided by 12.</p>
        <div className={ui.bar}>{filters.map(f=><strong key={f}>{f} · {unique.filter(e=>matches(e,f)).length}</strong>)}</div>
        <details><summary>Growth and confirmed subscription revenue · IST</summary>
          {chart.map(c=><div key={c.m} className={ui.row}>{c.m}
            <span><meter max={unique.length||1} value={c.count}/> {c.count} restaurants</span>
            <span><meter max={peak} value={c.sales}/> ₹{c.sales}</span></div>)}
        </details>
        <details><summary>Subscription payment history</summary>
          {payments.map(p=><p className={ui.row} key={p.id}>{accessDate(p.stamp)} · {p.name} · {p.term} · ₹{p.amount} · {p.state} · {p.reference_no}</p>)}
        </details>
        <details><summary>Owner dashboard announcement</summary>
          <form action={announce} className={ui.form}>
            <textarea aria-label="Announcement" name="message" maxLength={500} defaultValue={news?.message}/>
            <button>Publish to all owners</button>
          </form>
          <form action={announce} className={ui.bar}><button name="clear" value="yes">Clear announcement</button></form>
        </details>
      </section>
      <form className={ui.bar}>
        <input name="q" defaultValue={q} placeholder="Restaurant or email" aria-label="Search directory"/>
        <select name="filter" aria-label="Access" defaultValue={filter}><option value="">All restaurants</option>
          {filters.map(f=><option key={f}>{f}</option>)}</select><button>Search</button>
      </form>
      {entries.filter(e=>matches(e,filter) && (e.name+" "+e.email).toLowerCase().includes(String(q).trim().toLowerCase())).map(entry => (
        <article className={dashboard.panel} key={entry.email}>
          <h2 className={dashboard.panelTitle}>{entry.name}</h2>
          <p style={{ overflowWrap: "anywhere" }}>{entry.email} · {entry.verified ? "Verified" : "Unverified"}</p>
          <p>Registered {accessDate(entry.registered)} · Last order activity {entry.lastOrder?accessDate(entry.lastOrder):"—"}</p>
          <p>{states.get(entry.id)?.status} {states.get(entry.id)?.end ? " · Term ends "+accessDate(states.get(entry.id)!.end):""}</p>
          {due(entry) && !!entry.verified && <form action={remind} className={ui.bar}>
            <input type="hidden" name="owner" value={entry.ownerId}/>
            <input type="hidden" name="end" value={states.get(entry.id)!.end}/>
            <label><input type="checkbox" name="confirm" value="yes" required/> Confirm email to this owner</label>
            <button>Send renewal reminder</button>
          </form>}
          <form action={manageRestaurant} className={styles.controls}>
            <input type="hidden" name="restaurant" value={entry.id} />
            <strong>Access · {entry.activation}</strong>
            {entry.activation === "active" ? (
              <details>
                <summary>Suspend restaurant</summary>
                <p>Hide the menu and pause changes. Subscription dates continue.</p>
                <button name="intent" value="suspend">Confirm suspension</button>
              </details>
            ) : entry.activation === "pending" ?
              <button name="intent" value="activate">Activate restaurant</button> :
              <button name="intent" value="restore">Restore restaurant</button>}
          </form>
          {entry.payment && entry.activation === "active" && (
            <form action={manageRestaurant} className={styles.controls}>
              <input type="hidden" name="restaurant" value={entry.id} />
              <input type="hidden" name="payment" value={entry.payment} />
              <strong>₹{entry.amount} · {entry.term} · UPI {entry.reference_no}</strong>
              <label><input type="checkbox" name="received" value="yes" required /> I checked this credit in the platform bank account.</label>
              <button name="intent" value="confirm">Confirm payment</button>
              <button name="intent" value="reject" formNoValidate>Reject</button>
            </form>
          )}
        </article>
      ))}
    </main>
  );
}

export default function RestaurantsPage(props: Props) {
  return (
    <Suspense fallback={<p className={dashboard.page}>Checking access…</p>}>
      <Directory {...props} />
    </Suspense>
  );
}
