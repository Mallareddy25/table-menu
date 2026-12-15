"use server";

import { randomBytes } from "node:crypto";
import argon2 from "argon2";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { adminCookie, adminHash, standaloneAdmin, isPlatformAdmin, type AdminIdentity } from "@/lib/admin-session";

const options = {
  path: "/admin",
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
} as const;

export async function adminSignIn(_previous: string, form: FormData) {
  const email = form.get("email");
  const password = form.get("password");
  const invalid = "Invalid administrator credentials.";
  if (typeof email !== "string" || email.length > 254 ||
      typeof password !== "string" || !password) return invalid;

  const encoded = process.env.PLATFORM_ADMIN_HASH_B64;
  if (!encoded) return "Administrator sign-in is not configured yet.";
  const address = email.trim().toLowerCase();
  const configured = standaloneAdmin();
  if (configured && address !== configured) return invalid;
  if (password.length > 256 ||
      !(await argon2.verify(Buffer.from(encoded, "base64").toString("utf8"), password))) return invalid;

  const token = randomBytes(32).toString("hex");
  if (configured) {
    await db.execute("DELETE FROM platform_admin_sessions WHERE expires_at <= UTC_TIMESTAMP()");
    await db.execute(
      "INSERT INTO platform_admin_sessions (token_hash, expires_at) VALUES (?, UTC_TIMESTAMP()+INTERVAL 8 HOUR)",
      [adminHash(token)],
    );
  } else {
    const [accounts] = await db.execute<AdminIdentity[]>(
      "SELECT id, email FROM restaurant_owners WHERE email = ? LIMIT 1", [address],
    );
    const account = accounts[0];
    if (!account || !isPlatformAdmin(account)) return invalid;
    await db.execute(
      "INSERT INTO owner_sessions (token_hash, owner_id, expires_at) VALUES (?, ?, UTC_TIMESTAMP()+INTERVAL 8 HOUR)",
      [adminHash(token), account.id],
    );
  }
  (await cookies()).set(adminCookie, token, { ...options, maxAge: 28800 });
  redirect("/admin");
}

export async function adminSignOut() {
  const jar = await cookies();
  const token = jar.get(adminCookie)?.value;
  if (token) {
    await db.execute(standaloneAdmin()
      ? "DELETE FROM platform_admin_sessions WHERE token_hash = ?"
      : "DELETE FROM owner_sessions WHERE token_hash = ?", [adminHash(token)]);
  }
  jar.set(adminCookie, "", { ...options, maxAge: 0 });
  redirect("/admin/login");
}
