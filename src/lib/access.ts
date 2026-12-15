import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { db } from "@/lib/db";

// TiDB rejects FOR SHARE. Keep the rows locked through checkout on both engines.
export const checkoutLock = process.env.DB_HOST?.endsWith(".tidbcloud.com") ? "FOR UPDATE" : "FOR SHARE";

export const plans = { monthly: 499, yearly: 4990 } as const;

export interface Enrollment extends RowDataPacket {
  activation: "pending" | "active" | "suspended";
  pilot: number;
  published: number | null;
  paid: number | null;
  cancelled: number;
  clock: number;
}

const day = 86400;
export function accessDate(seconds: number) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
  }).format(seconds * 1000);
}

export const enrollmentColumns = `activation, pilot, cancelled_at IS NOT NULL AS cancelled,
       TIMESTAMPDIFF(SECOND,'1970-01-01',published_at) AS published,
       TIMESTAMPDIFF(SECOND,'1970-01-01',paid_until) AS paid,
       UNIX_TIMESTAMP() AS clock`;

export async function accessFor(id: number, transaction?: PoolConnection) {
  const [rows] = await (transaction ?? db).execute<Enrollment[]>(
    `SELECT ${enrollmentColumns}
     FROM restaurant_access WHERE restaurant_id = ? ${transaction ? checkoutLock : ""}`, [id],
  );
  return accessFromEnrollment(rows[0]);
}

export function accessFromEnrollment(row?: Enrollment) {
  const activation = row?.activation ?? "active";
  const pilot = !row || !!row.pilot;
  const published = row?.published ?? 0;
  const trialEnd = published ? published + 14 * day : 0;
  const end = row?.paid || trialEnd;
  const cancelled = !!row?.cancelled;
  const graceEnd = end && !cancelled ? end + 3 * day : end;
  const now = row?.clock ?? 0;
  const status = activation === "suspended" ? "Suspended"
    : activation === "pending" ? "Awaiting activation"
    : pilot ? "Free pilot"
    : !published ? "Draft"
    : cancelled ? (now < end ? "Cancelled at term end" : "Cancelled")
    : now >= graceEnd ? "Expired"
    : now >= end ? "Grace period"
    : row.paid ? "Paid" : "Free trial";
  const visible = activation === "active" && (pilot || !!published);
  const editable = activation !== "suspended" && (!published || now < graceEnd);
  return { status, activation, pilot, published, trialEnd, end, graceEnd, cancelled,
    visible, editable, ordering: visible && editable };
}
