"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { RowDataPacket } from "mysql2";
import { requireAdmin } from "@/lib/admin-session";
import { db } from "@/lib/db";
import { plans } from "@/lib/access";

function positiveId(value: FormDataEntryValue | null) {
  return typeof value === "string" && /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 4294967295
    ? Number(value) : null;
}

export async function manageRestaurant(form: FormData) {
  await requireAdmin();
  const id = positiveId(form.get("restaurant"));
  const intent = form.get("intent");
  const payment = positiveId(form.get("payment"));
  if (!id) redirect("/admin?notice=stale");
  const connection = await db.getConnection();
  let result = "stale";
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT r.id, COALESCE(a.activation,'active') AS activation, a.published_at
       FROM restaurants r LEFT JOIN restaurant_access a ON a.restaurant_id=r.id
       WHERE r.id=? FOR UPDATE`, [id],
    );
    const row = rows[0];
    if (row && intent === "suspend" && row.activation === "active") {
      await connection.execute(
        `INSERT INTO restaurant_access (restaurant_id,activation,pilot) VALUES (?,'suspended',1)
         ON DUPLICATE KEY UPDATE activation='suspended'`, [id],
      );
      result = "saved";
    } else if (row && ((intent === "activate" && row.activation === "pending") ||
        (intent === "restore" && row.activation === "suspended"))) {
      await connection.execute("UPDATE restaurant_access SET activation='active' WHERE restaurant_id=?", [id]);
      result = "saved";
    } else if (payment && row?.published_at && row.activation === "active" &&
        (intent === "reject" || (intent === "confirm" && form.get("received") === "yes"))) {
      const [claims] = await connection.execute<RowDataPacket[]>(
        `SELECT term,amount FROM subscription_payments
         WHERE id=? AND restaurant_id=? AND state='pending' FOR UPDATE`, [payment, id],
      );
      const term = claims[0]?.term;
      if ((term === "monthly" || term === "yearly") &&
          claims[0].amount === (term === "monthly" ? plans.monthly : plans.yearly)) {
        await connection.execute(
          "UPDATE subscription_payments SET state=?, reviewed_at=UTC_TIMESTAMP() WHERE id=? AND restaurant_id=?",
          [intent === "confirm" ? "confirmed" : "rejected", payment, id],
        );
        if (intent === "confirm") {
          const period = term === "yearly" ? "1 YEAR" : "1 MONTH";
          await connection.execute(
            `UPDATE restaurant_access SET paid_until=DATE_ADD(
               GREATEST(UTC_TIMESTAMP(),COALESCE(paid_until,DATE_ADD(published_at,INTERVAL 14 DAY))),
               INTERVAL ${period}), cancelled_at=NULL WHERE restaurant_id=?`, [id],
          );
        }
        result = "saved";
      }
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    if (error instanceof Error && "code" in error && error.code === "ER_DUP_ENTRY") result = "duplicate";
    else throw error;
  } finally {
    connection.release();
  }
  revalidatePath("/admin");
  revalidatePath("/owner", "layout");
  revalidatePath("/t/[token]", "page");
  redirect("/admin?notice=" + result);
}
