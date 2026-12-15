import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { RowDataPacket } from "mysql2";
import { db } from "./db";
import { hashToken } from "./owner-session";

export const adminCookie = "table_menu_admin";

export function standaloneAdmin() {
  return process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase() || "";
}

export interface AdminIdentity extends RowDataPacket {
  id: number;
  email: string;
}

export function isPlatformAdmin(account: AdminIdentity) {
  return process.env.PLATFORM_ADMIN_ACCOUNT ===
    hashToken(`${account.id}:${account.email.trim().toLowerCase()}`);
}

// Separate token namespaces even though the two sessions share a table.
export function adminHash(token: string) {
  // Rotating the administrator password also invalidates prior sessions.
  const email = standaloneAdmin();
  if (email) return hashToken(`platform:${email}:${process.env.PLATFORM_ADMIN_HASH_B64}:${token}`);
  return hashToken(`admin:${process.env.PLATFORM_ADMIN_HASH_B64}:${token}`);
}

export async function requireAdmin() {
  const token = (await cookies()).get(adminCookie)?.value;
  if (!process.env.PLATFORM_ADMIN_HASH_B64 || !token || !/^[a-f0-9]{64}$/.test(token)) redirect("/admin/login");

  const email = standaloneAdmin();
  if (email) {
    const [sessions] = await db.execute<RowDataPacket[]>(
      "SELECT 1 FROM platform_admin_sessions WHERE token_hash=? AND expires_at>UTC_TIMESTAMP()",
      [adminHash(token)],
    );
    if (!sessions.length) redirect("/admin/login");
    return { email };
  }
  const [accounts] = await db.execute<AdminIdentity[]>(
    `SELECT o.id, o.email FROM owner_sessions s
     JOIN restaurant_owners o ON o.id = s.owner_id
     WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP() LIMIT 1`,
    [adminHash(token)],
  );
  if (!accounts[0] || !isPlatformAdmin(accounts[0])) redirect("/admin/login");
}
