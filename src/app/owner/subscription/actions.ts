"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { requireOwner } from "@/lib/owner-session";
import { plans } from "@/lib/access";

export async function changeSubscription(form: FormData) {
  const owner = await requireOwner();
  const id = owner.restaurant_id;
  const intent = form.get("intent");
  const connection = await db.getConnection();
  let result = "unavailable";
  try {
    await connection.beginTransaction();
    // Serialize owner changes and admin reviews on the same restaurant row.
    await connection.execute("SELECT id FROM restaurants WHERE id=? FOR UPDATE", [id]);
    const [verified] = await connection.execute<RowDataPacket[]>(
      "SELECT 1 FROM verified_owners WHERE owner_id=?", [owner.owner_id],
    );
    const [access] = await connection.execute<RowDataPacket[]>(
      "SELECT activation,published_at FROM restaurant_access WHERE restaurant_id=? FOR UPDATE", [id],
    );
    const active = !access.length || access[0].activation === "active";
    if (!verified.length || !active) {
      result = "unavailable";
    } else if (intent === "publish" && !access[0]?.published_at) {
      const [ready] = await connection.execute<RowDataPacket[]>(
        `SELECT 1 FROM dining_tables WHERE restaurant_id=? AND EXISTS
         (SELECT 1 FROM menu_items WHERE restaurant_id=? AND (is_available=1 OR available_after<=UTC_TIMESTAMP())) LIMIT 1`, [id, id],
      );
      if (!ready.length) result = "setup";
      else {
        await connection.execute(
          `INSERT INTO restaurant_access (restaurant_id,activation,published_at)
           VALUES (?, 'active',UTC_TIMESTAMP())
           ON DUPLICATE KEY UPDATE pilot=0, published_at=UTC_TIMESTAMP()`, [id],
        );
        result = "published";
      }
    } else if (access[0]?.published_at && intent === "submit") {
      const term = form.get("term");
      const reference = String(form.get("reference") ?? "").trim().toUpperCase();
      if (!process.env.PLATFORM_UPI_ID || (term !== "monthly" && term !== "yearly") ||
        !/^[A-Z0-9]{8,40}$/.test(reference)) {
        result = "invalid";
      } else {
        await connection.execute(
          `INSERT INTO subscription_payments (restaurant_id,reference_no,term,amount,submitted_at)
           VALUES (?,?,?,?,UTC_TIMESTAMP())`, [id, reference, term, plans[term]],
        );
        result = "submitted";
      }
    } else if (access[0]?.published_at && intent === "cancel" && form.get("confirm") === "yes") {
      await connection.execute(
        "UPDATE restaurant_access SET cancelled_at=UTC_TIMESTAMP() WHERE restaurant_id=? AND cancelled_at IS NULL", [id],
      );
      await connection.execute(
        "UPDATE subscription_payments SET state='withdrawn', reviewed_at=UTC_TIMESTAMP() WHERE restaurant_id=? AND state='pending'", [id],
      );
      result = "cancelled";
    } else if (intent === "withdraw" && /^[1-9]\d{0,9}$/.test(String(form.get("payment")))) {
      const [changed] = await connection.execute<ResultSetHeader>(
        "UPDATE subscription_payments SET state='withdrawn', reviewed_at=UTC_TIMESTAMP() WHERE restaurant_id=? AND state='pending' AND id=?",
        [id, Number(form.get("payment")) || 0],
      );
      if (changed.affectedRows) result = "withdrawn";
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    if (error instanceof Error && "code" in error && error.code === "ER_DUP_ENTRY") result = "pending";
    else throw error;
  } finally {
    connection.release();
  }
  revalidatePath("/owner", "layout");
  revalidatePath("/admin");
  revalidatePath("/t/[token]", "page");
  redirect("/owner/subscription?notice=" + result);
}
