import { accessFromEnrollment, enrollmentColumns, type Enrollment } from "@/lib/access";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";

export const sessionCookie = "table_menu_owner";

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

interface Owner extends RowDataPacket {
  owner_id: number;
  restaurant_id: number;
  restaurant_name: string;
  email: string;
}

export async function requireOwner() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookie)?.value;

  if (!token || !/^[a-f0-9]{64}$/.test(token)) redirect("/owner/login");

  const [owners] = await db.query<(Owner & Enrollment)[]>(
    `SELECT o.id AS owner_id, o.restaurant_id, o.email, r.name AS restaurant_name
       , ${enrollmentColumns}
     FROM owner_sessions AS s
     JOIN restaurant_owners AS o ON o.id = s.owner_id
     JOIN restaurants AS r ON r.id = o.restaurant_id
     LEFT JOIN restaurant_access a ON a.restaurant_id = r.id
     WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()
     LIMIT 1`,
    [hashToken(token)],
  );

  if (!owners.length) redirect("/owner/login");

  const owner = owners[0];
  return {
    owner_id: owner.owner_id, restaurant_id: owner.restaurant_id,
    restaurant_name: owner.restaurant_name, email: owner.email,
    access: accessFromEnrollment(owner.activation ? owner : undefined),
  };
}

export async function requireEditor() {
  const owner = await requireOwner();
  if (!owner.access.editable) redirect("/owner/subscription");
  return owner;
}

export type StaffRole = "kitchen" | "waiter" | "cashier";
interface Staff extends RowDataPacket {
  restaurant_id: number;
  restaurant_name: string;
  role: StaffRole;
}

export async function requireService() {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (token && /^staff-[a-f0-9]{64}$/.test(token)) {
    const [rows] = await db.query<(Staff & Enrollment)[]>(
      `SELECT a.restaurant_id,r.name restaurant_name,a.position_name role, ${enrollmentColumns}
       FROM staff_sessions s JOIN staff_accounts a ON s.staff_id=a.id
       JOIN restaurants r ON r.id=a.restaurant_id
       LEFT JOIN restaurant_access ra ON ra.restaurant_id=r.id
       WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP()`, [hashToken(token)],
    );
    if (!rows.length) redirect("/staff/login");
    const staff = rows[0];
    return {
      restaurant_id: staff.restaurant_id, restaurant_name: staff.restaurant_name,
      role: staff.role, access: accessFromEnrollment(staff.activation ? staff : undefined),
    };
  }
  return { ...await requireOwner(), role: "owner" as const };
}
