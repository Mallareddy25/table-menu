"use server";

import { revalidatePath } from "next/cache";
import type { ResultSetHeader } from "mysql2";
import { db } from "@/lib/db";
import { accessFor } from "@/lib/access";
import { requireService } from "@/lib/owner-session";
import { steps, type ActiveStatus } from "./workflow";

function validId(id: string) {
  return typeof id === "string" && /^[1-9]\d{0,19}$/.test(id) &&
    (id.length < 20 || id <= "18446744073709551615");
}

export async function updateOrder(
  id: string,
  status: ActiveStatus,
  _previous: string,
  form: FormData,
) {
  const owner = await requireService();
  if ((await accessFor(owner.restaurant_id)).activation === "suspended") return "Restaurant suspended.";
  const intent = form.get("intent");
  if (
    !validId(id) ||
    typeof status !== "string" || !Object.hasOwn(steps, status) ||
    (intent !== "advance" && intent !== "cancel")
  ) {
    return "Invalid order update.";
  }

  if (owner.role !== "owner" && (intent === "cancel" ||
      (owner.role === "kitchen" ? status === "ready" :
       owner.role === "waiter" ? !["new","ready"].includes(status) : true))) return "Not permitted for this role.";
  const next = intent === "cancel" ? "cancelled" : steps[status].next;
  try {
    const [result] = await db.execute<ResultSetHeader>(
      `UPDATE orders SET status = ?
       WHERE id = CAST(? AS UNSIGNED) AND restaurant_id = ? AND status = ?
         AND (? <> 'cancelled' OR payment_status = 'unpaid')`,
      [next, id, owner.restaurant_id, status, next],
    );
    revalidatePath("/owner/orders");
    return result.affectedRows === 1 ? "" : "Order changed or unavailable. Refresh orders.";
  } catch (error) {
    console.error("Order update failed", error);
    return "Could not update this order. Please try again.";
  }
}

export async function markPaid(id: string, _previous: string, form: FormData) {
  const owner = await requireService();
  if ((await accessFor(owner.restaurant_id)).activation === "suspended") return "Restaurant suspended.";
  if (owner.role !== "owner" && owner.role !== "cashier") return "Cashier access required.";
  const method = form.get("method");
  if (!validId(id) || typeof method !== "string" ||
      !["cash", "upi", "card", "other"].includes(method)) {
    return "Select a valid payment method.";
  }

  try {
    const [result] = await db.execute<ResultSetHeader>(
      `UPDATE orders
       SET payment_status = 'paid', payment_method = ?, paid_at = CURRENT_TIMESTAMP
       WHERE restaurant_id = ? AND id = CAST(? AS UNSIGNED)
         AND visit_id IS NULL AND payment_status = 'unpaid' AND status <> 'cancelled'`,
      [method, owner.restaurant_id, id],
    );
    revalidatePath("/owner/orders");
    if (!result.affectedRows) return "Order already paid or unavailable.";
    revalidatePath("/owner");
    revalidatePath("/owner/sales");
    return "";
  } catch (error) {
    console.error("Payment update failed", error);
    return "Could not record payment. Check the order before retrying.";
  }
}
