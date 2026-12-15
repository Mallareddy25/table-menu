"use server";

import { randomBytes } from "node:crypto";
import argon2 from "argon2";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { db } from "@/lib/db";
import { consumeCode, sendCode } from "@/lib/email-code";
import { hashToken, requireOwner, sessionCookie } from "@/lib/owner-session";

interface Account extends RowDataPacket {
  id: number;
  password_hash: string;
  profile_restaurant_id: number | null;
}

async function createSession(ownerId: number, connection: PoolConnection | typeof db = db) {
  const token = randomBytes(32).toString("hex");

  await connection.execute(
    `INSERT INTO owner_sessions (token_hash, owner_id, expires_at)
     VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))`,
    [hashToken(token), ownerId],
  );

  return token;
}

async function setSessionCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.set(sessionCookie, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 8 * 60 * 60,
  });
}

export async function signIn(
  _previousMessage: string,
  form: FormData,
): Promise<string> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = form.get("password");

  if (!email || typeof password !== "string" || !password) {
    return "Enter your email and password.";
  }

  const [accounts] = await db.execute<Account[]>(
    `SELECT o.id, o.password_hash,
            d.restaurant_id AS profile_restaurant_id
     FROM restaurant_owners AS o
     LEFT JOIN restaurant_details AS d
       ON d.restaurant_id = o.restaurant_id
     WHERE o.email = ?
     LIMIT 1`,
    [email],
  );

  const account = accounts[0];

  if (!account || !(await argon2.verify(account.password_hash, password))) {
    return "Email or password is incorrect.";
  }

  await setSessionCookie(await createSession(account.id));

  if (account.profile_restaurant_id === null) {
    redirect("/owner/profile?setup=1");
  }

  redirect("/owner");
}

export async function signOut() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookie)?.value;

  if (token && /^[a-f0-9]{64}$/.test(token)) {
    await db.execute("DELETE FROM owner_sessions WHERE token_hash = ?", [
      hashToken(token),
    ]);
  }

  if (token && /^staff-[a-f0-9]{64}$/.test(token)) {
    await db.execute("DELETE FROM staff_sessions WHERE token_hash=?", [hashToken(token)]);
  }
  cookieStore.delete(sessionCookie);
  redirect("/owner/login");
}
function emailsMatch(email: string, form: FormData) {
  const confirmation = form.get("confirmEmail");
  return !!email && typeof confirmation === "string" && email === confirmation.trim().toLowerCase();
}

export async function registerOwner(_previous: string, form: FormData): Promise<string> {
  const rawName = form.get("name");
  const rawEmail = form.get("email");
  const password = form.get("password");
  const name = typeof rawName === "string" ? rawName.trim() : "";
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

  if (!emailsMatch(email, form)) return "The email addresses don’t match.";
  if (!name || name.length > 100 || /\p{Cc}/u.test(name)) {
    return "Enter a restaurant name up to 100 characters.";
  }
  const [local, domain, extra] = email.split("@");
  if (email.length > 254 || extra !== undefined || !domain || !domain.includes(".") ||
      local.length > 64 || !/^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*$/.test(local) ||
      domain.split(".").some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
    return "Enter a valid email address.";
  }
  if (typeof password !== "string" || password.length < 12 || password.length > 256 || !password.trim()) {
    return "Use a password with 12 to 256 characters.";
  }

  const prefix = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 80).replace(/^-|-$/g, "");
  const slug = `${prefix || "restaurant"}-${randomBytes(8).toString("hex")}`;
  const code = String(form.get("code") ?? "").trim().toLowerCase();
  const connection = await db.getConnection();
  let token: string;
  try {
    await connection.beginTransaction();
    if (!(await consumeCode(connection, email, "verify", code))) {
      await connection.commit();
      return "Check your six-digit verification code. After five incorrect tries, request a new code.";
    }
    const passwordHash = await argon2.hash(password);
    const [restaurant] = await connection.execute<ResultSetHeader>(
      "INSERT INTO restaurants (name, slug) VALUES (?, ?)", [name, slug],
    );
    const [owner] = await connection.execute<ResultSetHeader>(
      "INSERT INTO restaurant_owners (restaurant_id, email, password_hash) VALUES (?, ?, ?)",
      [restaurant.insertId, email, passwordHash],
    );
    await connection.execute("INSERT INTO verified_owners VALUES (?,UTC_TIMESTAMP())", [owner.insertId]);
    await connection.execute("INSERT INTO restaurant_access (restaurant_id) VALUES (?)", [restaurant.insertId]);
    token = await createSession(owner.insertId, connection);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    if (error instanceof Error && "code" in error && error.code === "ER_DUP_ENTRY") {
      return "An account with this email already exists. Sign in instead.";
    }
    return "Could not create your account. Please try again.";
  } finally {
    connection.release();
  }

  await setSessionCookie(token);
  redirect("/owner/profile?setup=1");
}

export async function requestCode(_previous: string, form: FormData) {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const purpose = form.get("purpose");
  if (!emailsMatch(email, form)) return { ok: false, message: "The email addresses don’t match." };
  if (purpose !== "reset" && purpose !== "verify") return { ok: false, message: "Invalid request." };
  return sendCode(email, purpose);
}

export async function verifyOwner(_previous: string, form: FormData) {
  const owner = await requireOwner();
  if (!emailsMatch(owner.email.trim().toLowerCase(), form)) return "The email addresses don’t match.";
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const code = String(form.get("code") ?? "").trim().toLowerCase();
    if (!await consumeCode(connection, owner.email.trim().toLowerCase(), "verify", code)) {
      await connection.commit();
      return "Invalid or expired code. After five incorrect tries, request a new code.";
    }
    await connection.execute("INSERT IGNORE INTO verified_owners VALUES (?,UTC_TIMESTAMP())", [owner.owner_id]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  redirect("/owner/subscription");
}

export async function resetPassword(_previous: string, form: FormData) {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!emailsMatch(email, form)) return "The email addresses don’t match.";
  const code = String(form.get("code") ?? "").trim().toLowerCase();
  const password = form.get("password");
  if (typeof password !== "string" || password.length < 12 || password.length > 256 || !password.trim()) {
    return "Use a password with 12 to 256 characters.";
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    if (!await consumeCode(connection, email, "reset", code)) {
      await connection.commit();
      return "Invalid or expired code. After five incorrect tries, request a new code.";
    }
    const [rows] = await connection.execute<Account[]>(
      "SELECT id FROM restaurant_owners WHERE BINARY LOWER(email)=BINARY ? FOR UPDATE", [email],
    );
    if (!rows.length) {
      await connection.commit();
      return "No owner account for this verified address.";
    }
    const id = rows[0].id;
    await connection.execute("UPDATE restaurant_owners SET password_hash=? WHERE id=?",
      [await argon2.hash(password), id]);
    await connection.execute("DELETE FROM owner_sessions WHERE owner_id=?", [id]);
    await connection.execute("INSERT IGNORE INTO verified_owners VALUES (?,UTC_TIMESTAMP())", [id]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  (await cookies()).delete(sessionCookie);
  redirect("/owner/login");
}
