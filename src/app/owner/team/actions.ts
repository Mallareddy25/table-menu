"use server";

import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { requireOwner, requireEditor, hashToken, sessionCookie } from "@/lib/owner-session";

export async function staffLogin(_previous: string, form: FormData) {
  const username = String(form.get("username")).trim().toLowerCase();
  const password = form.get("password");
  const [rows] = await db.execute<RowDataPacket[]>("SELECT id,password_hash FROM staff_accounts WHERE username=?", [username]);
  if (!rows.length || typeof password !== "string" || !await argon2.verify(rows[0].password_hash,password)) {
    return "Invalid staff username or password.";
  }
  const token = "staff-" + randomBytes(32).toString("hex");
  await db.execute("INSERT INTO staff_sessions VALUES (?,?,UTC_TIMESTAMP()+INTERVAL 8 HOUR)", [hashToken(token),rows[0].id]);
  (await cookies()).set(sessionCookie,token,{ httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:28800 });
  redirect("/staff");
}

export async function manageStaff(form: FormData) {
  if (form.get("remove")) {
    const owner = await requireOwner();
    const id = Number(form.get("remove"));
    if (Number.isSafeInteger(id) && id>0) {
      await db.execute("DELETE FROM staff_accounts WHERE restaurant_id=? AND id=?", [owner.restaurant_id,id]);
    }
    redirect("/owner/team");
  }
  const owner = await requireEditor();
  const username = String(form.get("username")??"").trim().toLowerCase();
  const password = String(form.get("password")??"");
  const role = String(form.get("role"));
  if (!/^[a-z0-9._-]{4,60}$/.test(username) || !["kitchen","waiter","cashier"].includes(role)
      || password.trim().length<12 || password.length>256) redirect("/owner/team?error=invalid");
  try {
    await db.execute("INSERT INTO staff_accounts (restaurant_id,username,position_name,password_hash) VALUES (?,?,?,?)",
      [owner.restaurant_id, username,role,await argon2.hash(password)]);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code==="ER_DUP_ENTRY") redirect("/owner/team?error=taken");
    throw error;
  }
  redirect("/owner/team");
}
