"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { accessFor, checkoutLock } from "@/lib/access";
import { checkTable } from "@/lib/table-service";
import { bill, money, selection, type Choices } from "@/lib/pricing";
import { db } from "@/lib/db";

interface TableRow extends RowDataPacket {
  id: number;
  restaurant_id: number;
}

interface DishRow extends RowDataPacket {
  id: number;
  name: string;
  price: string;
  choices: Choices | null;
}

interface ReceiptRow extends RowDataPacket {
  id: string;
  menu_item_id: number | null;
  quantity: number;
}

type CartItem = {
  id: number;
  quantity: number;
  variant?: string;
  extras?: string[];
};

export async function placeOrder(token: string, items: CartItem[], requestKey: string,
  details: {pin?:string; instructions?:string; coupon?:string; expected?:number} = {}) {
  if(!details || [details.pin, details.instructions, details.coupon].some(v=>v!==undefined && typeof v!=="string") ||
    (details.instructions?.length??0)>300 || (details.coupon?.length??0)>32) return {error:"Check the order details."};
  if (
    typeof requestKey !== "string" || !/^[a-f0-9]{64}$/.test(requestKey) ||
    typeof token !== "string" ||
    !/^[0-9a-f-]{36}$/i.test(token) ||
    !Array.isArray(items) ||
    items.length < 1 ||
    items.length > 50
  ) {
    return { error: "Your cart is invalid. Please refresh the menu." };
  }

  const cleanItems: CartItem[] = [];
  const seen = new Set<number>();

  for (const item of items) {
    if (
      !item ||
      (item.variant!==undefined && typeof item.variant!=="string") ||
      (item.extras!==undefined && (!Array.isArray(item.extras) || item.extras.length>6 || item.extras.some((e:unknown)=>typeof e!=="string"))) ||
      !Number.isSafeInteger(item.id) ||
      item.id < 1 || item.id > 4294967295 ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 20 ||
      seen.has(item.id)
    ) {
      return { error: "Check the items and quantities in your cart." };
    }

    seen.add(item.id);
    cleanItems.push({ id:item.id, quantity:item.quantity, variant:item.variant??"",extras:item.extras??[] });
  }

  // The client keeps the same random key for retries of this cart. Only a
  // digest of the derived private receipt key is stored (unique in orders).
  const trackingKey = createHash("sha256").update(`${token}:${requestKey}`).digest("hex");
  const trackingHash = createHash("sha256").update(trackingKey).digest();
  const connection = await db.getConnection();
  let inTransaction = false;

  try {
    await connection.beginTransaction();
    inTransaction = true;
    // Serialize submissions for this table, including retries and rate checks.
    const [tables] = await connection.execute<TableRow[]>(
      `SELECT id, restaurant_id, managed
       FROM dining_tables
       WHERE qr_token = ?
       LIMIT 1 FOR UPDATE`,
      [token],
    );

    const table = tables[0];
    if (!table) {
      return { error: "This table QR code is not valid." };
    }

    const [previous] = await connection.execute<ReceiptRow[]>(
      `SELECT CAST(o.id AS CHAR) AS id, i.menu_item_id, i.quantity
       FROM orders o JOIN order_items i ON i.order_id = o.id
       WHERE o.tracking_hash = ? AND o.restaurant_id = ? AND o.dining_table_id = ?`,
      [trackingHash, table.restaurant_id, table.id],
    );
    if (previous.length) {
      const matches = previous.length === cleanItems.length && previous.every((row) =>
        cleanItems.some((item) => item.id === row.menu_item_id && item.quantity === row.quantity));
      if (!matches) return { error: "A previous order used this request. Check with staff before retrying." };
      return { success: true as const, trackingKey, orderId: previous[0].id };
    }

    const check=await checkTable(connection,table,details.pin??"");
    if(!check.settings) {
      await connection.commit();
      inTransaction=false;
      return {error:check.error!};
    }
    const {settings,visitId}=check;
    if(details.coupon && details.coupon.trim().toUpperCase()!==settings.coupon) return {error:"Invalid coupon."};

    const [recent] = await connection.execute<RowDataPacket[]>(
      `SELECT id FROM orders
       WHERE restaurant_id = ? AND dining_table_id = ?
         AND created_at > CURRENT_TIMESTAMP - INTERVAL 1 MINUTE
       LIMIT 5`,
      [table.restaurant_id, table.id],
    );
    if (recent.length >= 5) {
      return { error: "This table has sent several orders. Wait a minute or ask staff for help." };
    }

    const placeholders = cleanItems.map(() => "?").join(", ");
    const [dishes] = await connection.execute<DishRow[]>(
      `SELECT id, name, price, choices
       FROM menu_items
       WHERE restaurant_id = ?
         AND (is_available = TRUE OR available_after<=UTC_TIMESTAMP())
         AND id IN (${placeholders}) ${checkoutLock}`,
      [table.restaurant_id, ...cleanItems.map((item) => item.id)],
    );

    if (dishes.length !== cleanItems.length) {
      return { error: "One or more dishes are unavailable. Refresh the menu." };
    }

    const dishById = new Map(dishes.map((dish) => [dish.id, dish]));
    const orderItems = [];
    for (const item of cleanItems) {
      const dish = dishById.get(item.id)!;
      const option=selection(dish.price,dish.choices,item.variant??"",item.extras??[]);
      if(!option || option.amount>9999999999 || option.amount*item.quantity>9999999999) {
        return {error:"Dish options changed. Please refresh the menu."};
      }
      orderItems.push({ ...dish,price:money(option.amount),label:option.label,quantity:item.quantity,linePaise:option.amount*item.quantity });
    }
    const subtotal=orderItems.reduce((sum,item)=>sum+item.linePaise,0);
    const {discount,tax,service,total}=bill(subtotal,settings,details.coupon??"");
    if(details.expected!==undefined && details.expected!==total) return {error:"Prices changed. Refresh the menu before ordering."};
    if(subtotal>9999999999) return {error:"Subtotal out of range."};
    if (!Number.isSafeInteger(total) || total < 0 || total > 9999999999) {
      return { error: "Order total is out of range. Please check your cart." };
    }

    const [orderResult] = await connection.execute<ResultSetHeader>(
      `INSERT INTO orders (restaurant_id, dining_table_id, total, tracking_hash,visit_id,instructions,discount,service_fee,tax,eta_minutes)
       VALUES (?, ?, ?, ?,?,?,?,?,?,?)`,
      [table.restaurant_id, table.id, money(total), trackingHash,visitId,details.instructions?.trim()||null,money(discount),money(service),money(tax),settings.eta||null],
    );

    for (const item of orderItems) {
      await connection.execute(
        `INSERT INTO order_items
          (order_id, menu_item_id, dish_name, unit_price, quantity, line_total, selection)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          orderResult.insertId,
          item.id,
          item.name,
          item.price,
          item.quantity,
          money(item.linePaise),item.label||null,
        ],
      );
    }

    await connection.commit();
    inTransaction = false;
    revalidatePath("/owner");
    revalidatePath("/owner/orders");
    return { success: true as const, trackingKey, orderId: String(orderResult.insertId) };
  } catch (error) {
    console.error("Order submission failed:", error);
    return { error: "Could not place the order. Please try again." };
  } finally {
    try {
      if (inTransaction) await connection.rollback();
    } finally {
      connection.release();
    }
  }
}
export async function callWaiter(token:string,pin:string) {
  if(typeof token!=="string" || token.length!==36 || typeof pin!=="string") return "Invalid table.";
  const c=await db.getConnection();
  try {
    await c.beginTransaction();
    const [[table]]=await c.execute<RowDataPacket[]>("SELECT id,restaurant_id,managed FROM dining_tables WHERE qr_token=? FOR UPDATE",[token]);
    if(!table) {await c.rollback();return "Invalid table.";}
    const check=await checkTable(c,table,pin);
    if(!check.settings) {await c.commit();return check.error!;}
    const [result]=await c.execute<ResultSetHeader>(
      `UPDATE dining_tables SET waiter_called=UTC_TIMESTAMP() WHERE id=? AND waiter_called IS NULL
       AND (waiter_cleared IS NULL OR waiter_cleared<UTC_TIMESTAMP()-INTERVAL 1 MINUTE)`,[table.id]);
    await c.commit();
    return result.affectedRows?"Staff notified.":"A call is pending or was just answered.";
  } catch(e) {await c.rollback();throw e;} finally {c.release();}
}

export async function checkCoupon(token:string, code:string) {
  if(typeof token!=="string" || !/^[0-9a-f-]{36}$/i.test(token) ||
    typeof code!=="string" || !/^[A-Z0-9_-]{1,32}$/.test(code)) return false;
  const [[row]]=await db.execute<RowDataPacket[]>(
    `SELECT t.restaurant_id,d.service_settings FROM dining_tables t
     JOIN restaurant_details d ON d.restaurant_id=t.restaurant_id WHERE t.qr_token=?`,[token]);
  if(row?.service_settings?.coupon!==code) return false;
  return (await accessFor(row.restaurant_id)).ordering;
}
