import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { accessFor, checkoutLock } from "@/lib/access";
import { defaults, isOpen, type Settings } from "@/lib/pricing";

// Call with the dining table locked. Commit a failed PIN attempt before returning.
export async function checkTable(c:PoolConnection, table:RowDataPacket, pin:string) {
  const access=await accessFor(table.restaurant_id,c);
  if (!access.ordering) return {error:"Ordering is paused. Please ask staff for help."};
  const [[row]]=await c.execute<RowDataPacket[]>(
    `SELECT service_settings FROM restaurant_details WHERE restaurant_id=? ${checkoutLock}`,[table.restaurant_id]);
  const settings:Settings={...defaults,...row?.service_settings};
  if(!isOpen(settings,new Date())) return {error:"Ordering is closed right now."};
  let visitId:number|null=null;
  if(table.managed){
    const [[visit]]=await c.execute<RowDataPacket[]>(
      "SELECT id,pin,locked_until > UTC_TIMESTAMP() locked FROM dining_visits WHERE active_table=? FOR UPDATE",[table.id]);
    if(!visit) return {error:"Please ask staff to open your table."};
    if(visit.locked) return {error:"Too many PIN attempts. Try again in one minute."};
    if(!/^\d{6}$/.test(pin) || pin!==visit.pin){
      await c.execute(`UPDATE dining_visits SET locked_until=IF(failed_attempts>=4,UTC_TIMESTAMP()+INTERVAL 1 MINUTE,NULL),
        failed_attempts=MOD(failed_attempts+1,5) WHERE id=?`,[visit.id]);
      return {error:"Check the six-digit table PIN with staff."};
    }
    visitId=visit.id;
  }
  return {settings,visitId};
}
