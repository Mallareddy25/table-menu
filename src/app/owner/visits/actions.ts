"use server";
import { randomInt } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { RowDataPacket } from "mysql2";
import { requireService } from "@/lib/owner-session";
import { db } from "@/lib/db";
import { accessFor } from "@/lib/access";

export async function tableAction(form:FormData) {
  const user=await requireService();
  const path=user.role==="owner"?"/owner/visits":"/staff/visits";
  const table=Number(form.get("table"));
  const intent=form.get("intent");
  const access=await accessFor(user.restaurant_id);
  if (!Number.isSafeInteger(table) || table<=0 || user.role==="kitchen" || access.activation==="suspended") redirect(path+"?error=1");
  const c=await db.getConnection();
  let ok=false;
  try {
    await c.beginTransaction();
    const [[row]]=await c.execute<RowDataPacket[]>(
      "SELECT id FROM dining_tables WHERE id=? AND restaurant_id=? FOR UPDATE",[table,user.restaurant_id]);
    if (row) {
      const [[visit]]=await c.execute<RowDataPacket[]>("SELECT id FROM dining_visits WHERE active_table=? FOR UPDATE",[table]);
      if (intent==="respond") {
        await c.execute("UPDATE dining_tables SET waiter_called=NULL,waiter_cleared=UTC_TIMESTAMP() WHERE id=?",[table]);
        ok=true;
      } else if (!visit && intent==="open" && access.ordering) {
        await c.execute("INSERT INTO dining_visits (dining_table_id,started_at,pin) VALUES (?,UTC_TIMESTAMP(),?)",
          [table,String(randomInt(100000,1000000))]);
        await c.execute("UPDATE dining_tables SET managed=1 WHERE id=?",[table]);
        ok=true;
      } else if (!visit && user.role==="owner" && intent==="individual" && access.editable) {
        await c.execute("UPDATE dining_tables SET managed=0 WHERE id=?",[table]);
        ok=true;
      } else if (visit && visit.id===Number(form.get("visit"))) {
        const [orders]=await c.execute<RowDataPacket[]>(
          "SELECT id,status,payment_status,total FROM orders WHERE restaurant_id=? AND visit_id=? AND dining_table_id=? AND status<>'cancelled' FOR UPDATE",
          [user.restaurant_id,visit.id,table]);
        const balance=orders.reduce((n,o)=>n+(o.payment_status==="paid"?0:Math.round(Number(o.total)*100)),0);
        const method=String(form.get("method"));
        const canPay=intent==="settle" && user.role!=="waiter" && form.get("received")==="yes" &&
          ["cash","upi","card","other"].includes(method) && String(balance)===form.get("balance");
        if (orders.every(o=>o.status==="served") && (canPay || (intent==="close" && orders.every(o=>o.payment_status==="paid")))) {
          if (canPay) await c.execute(
            "UPDATE orders SET payment_status='paid',payment_method=?,paid_at=CURRENT_TIMESTAMP WHERE restaurant_id=? AND visit_id=? AND status='served' AND payment_status='unpaid'",
            [method,user.restaurant_id,visit.id]);
          await c.execute("UPDATE dining_visits SET closed_at=UTC_TIMESTAMP(),pin=NULL WHERE id=?",[visit.id]);
          await c.execute("UPDATE dining_tables SET waiter_called=NULL WHERE id=?",[table]);
          ok=true;
        }
      }
    }
    await c.commit();
  } catch(e) {await c.rollback();throw e;} finally {c.release();}
  revalidatePath("/owner","layout");
  revalidatePath("/staff","layout");
  redirect(path+(ok?"":"?error=1"));
}
