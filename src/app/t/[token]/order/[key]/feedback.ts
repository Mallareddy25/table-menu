"use server";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";

export async function feedback(token:string,key:string,form:FormData) {
  const rating=Number(form.get("rating"));
  const note=String(form.get("feedback")??"").trim();
  if(!Number.isInteger(rating)||rating<1||rating>5||note.length>600 ||
     typeof token!=="string" || typeof key!=="string" || !/^[a-f0-9]{64}$/.test(key))return;
  await db.execute(`UPDATE orders o JOIN dining_tables t ON t.id=o.dining_table_id AND o.restaurant_id=t.restaurant_id
    SET o.rating=?,o.feedback=? WHERE t.qr_token=? AND o.tracking_hash=? AND o.status='served' AND o.rating IS NULL`,
    [rating,note,token,createHash("sha256").update(key).digest()]);
  revalidatePath("/t/[token]/order/[key]","page");
  revalidatePath("/owner/feedback");
}
