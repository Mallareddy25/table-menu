import { Suspense } from "react";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { defaults, type Settings } from "@/lib/pricing";
import { requireEditor } from "@/lib/owner-session";
import styles from "../dashboard.module.css";
import ui from "../operations.module.css";

async function save(form:FormData) {
  "use server";
  const owner=await requireEditor();
  const get=(key:string)=>String(form.get(key)??"").trim();
  const settings:Settings={
    opens:get("opens"),closes:get("closes"),coupon:get("coupon").toUpperCase(),eta:Number(get("eta")),
    logo:get("logo"),cover:get("cover"),tax:Number(get("tax")),service:Number(get("service")),discount:Number(get("discount")),
  };
  const hours=[settings.opens,settings.closes];
  if((hours.some(Boolean) && !hours.every(v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v))) ||
    !/^[A-Z0-9_-]{0,32}$/.test(settings.coupon) || !Number.isInteger(settings.eta) || settings.eta<0 || settings.eta>600 ||
    [settings.logo,settings.cover].some(v=>v && (v.length>1000 || !URL.canParse(v) || new URL(v).protocol!=="https:" || !!new URL(v).username)) ||
    [settings.tax,settings.service,settings.discount].some(v=>!Number.isFinite(v)||v<0||v>100||Number(v.toFixed(2))!==v))
    redirect("/owner/service?result=invalid");
  const data=JSON.stringify(settings);
  await db.execute("INSERT INTO restaurant_details (restaurant_id,service_settings) VALUES (?,?) ON DUPLICATE KEY UPDATE service_settings=?",[owner.restaurant_id,data,data]);
  revalidatePath("/t/[token]","page");
  redirect("/owner/service?result=saved");
}
type Props={searchParams:Promise<{result?:string}>};
async function SettingsForm({searchParams}:Props) {
  const owner=await requireEditor();
  const [[row]]=await db.execute<RowDataPacket[]>("SELECT service_settings FROM restaurant_details WHERE restaurant_id=?",[owner.restaurant_id]);
  const s:Settings={...defaults,...row?.service_settings};
  const {result}=await searchParams;
  return <main className={styles.page}>
    <header className={styles.header}><p>{owner.restaurant_name}</p><h1>Service settings</h1></header>
    <section className={styles.panel}>
      {result && <p role="status">{result==="saved"?"Settings saved.":"Check both times, percentages, coupon and HTTPS image links."}</p>}
      <form action={save} className={ui.form}>
        <h2 className={styles.panelTitle}>Daily ordering hours · IST</h2>
        <p>Leave both blank for all day. Overnight hours are supported.</p>
        <label>Open<input type="time" name="opens" defaultValue={s.opens}/></label>
        <label>Close<input type="time" name="closes" defaultValue={s.closes}/></label>
        <label>Estimated preparation in minutes · 0 hides it<input type="number" min="0" max="600" name="eta" defaultValue={s.eta}/></label>
        <h2 className={styles.panelTitle}>Pricing</h2>
        <p>Each percentage defaults to zero. Tax and service are each calculated on the discounted subtotal. Only enable charges appropriate to your restaurant.</p>
        {(["discount","tax","service"] as const).map(k=><label key={k}>{{discount:"Discount",tax:"Tax / GST",service:"Service charge"}[k]} %
          <input name={k} type="number" step="0.01" min="0" max="100" defaultValue={s[k]}/></label>)}
        <label>Coupon code · blank applies discount automatically<input name="coupon" maxLength={32} defaultValue={s.coupon}/></label>
        <h2 className={styles.panelTitle}>Menu images</h2>
        <label>Logo HTTPS URL<input type="url" name="logo" defaultValue={s.logo}/></label>
        <label>Cover HTTPS URL<input type="url" name="cover" defaultValue={s.cover}/></label>
        <button>Save settings</button>
      </form>
    </section>
  </main>;
}
export default function ServicePage(props:Props){return <Suspense fallback={<p>Loading…</p>}><SettingsForm {...props}/></Suspense>}
