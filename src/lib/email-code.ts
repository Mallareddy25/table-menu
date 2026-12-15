import { randomInt } from "node:crypto";
import nodemailer from "nodemailer";
import type { PoolConnection, ResultSetHeader } from "mysql2/promise";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/owner-session";

type Purpose = "verify" | "reset";
const sent = { ok: true, message: "Check your inbox for a code. Allow a minute before requesting another." };

export async function sendCode(email: string, purpose: Purpose) {
  if (email.length > 254 || !/^[a-z0-9_+%.-]+@[a-z0-9.-]+\.[a-z0-9-]+$/.test(email)) {
    return { ok: false, message: "Enter a valid email address." };
  }
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
  const testInbox = process.env.LOCAL_TEST_MAIL === "true" && SMTP_HOST === "inbox" && SMTP_PORT === "1025";
  if (!SMTP_HOST || !SMTP_FROM || (!testInbox && (!SMTP_USER || !SMTP_PASSWORD))) {
    return { ok: false, message: "Email delivery is not configured. Contact the platform administrator." };
  }
  const code = randomInt(1_000_000).toString().padStart(6, "0");
  const digest = hashToken(`${purpose}:${email}:${code}`);
  const address = hashToken(email);
  const [result] = await db.execute<ResultSetHeader>(
    `INSERT INTO owner_email_checks (email_hash,purpose,code_hash,sent_at)
     VALUES (?,?,?,UTC_TIMESTAMP())
     ON DUPLICATE KEY UPDATE
       attempts=IF(sent_at <= UTC_TIMESTAMP()-INTERVAL 1 MINUTE, 0, attempts),
       code_hash=IF(sent_at <= UTC_TIMESTAMP()-INTERVAL 1 MINUTE, ?, code_hash),
       sent_at=IF(sent_at <= UTC_TIMESTAMP()-INTERVAL 1 MINUTE, UTC_TIMESTAMP(), sent_at)`,
    [address, purpose, digest, digest],
  );
  // mysql2 can report a matched row even when nothing changed.
  if (!result.affectedRows) return sent;
  const [current] = await db.execute(
    "SELECT 1 FROM owner_email_checks WHERE email_hash=? AND purpose=? AND code_hash=?",
    [address, purpose, digest],
  );
  if (!Array.isArray(current) || !current.length) return sent;
  const port = Number(SMTP_PORT || 587);
  const transport = testInbox
    ? nodemailer.createTransport({ host: "inbox", port: 1025, ignoreTLS: true })
    : nodemailer.createTransport({
    host: SMTP_HOST, port, secure: port === 465, requireTLS: true,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
  });
  const title = purpose === "reset" ? "Reset your Table Menu password" : "Verify your Table Menu email";
  try {
    await transport.sendMail({
      from: SMTP_FROM, to: email, subject: title,
      text: `${title}\n\nYour one-time code is ${code}. It expires in 15 minutes. Never share it. If you didn't request this, ignore this email.`,
    });
    return sent;
  } catch {
    await db.execute("DELETE FROM owner_email_checks WHERE email_hash=? AND purpose=? AND code_hash=?",
      [address, purpose, digest]);
    return { ok: false, message: "Could not send the email. Please try again later." };
  }
}

export async function consumeCode(connection: PoolConnection, email: string, purpose: Purpose, code: string) {
  if (!/^[0-9]{6}$/.test(code)) return false;
  const [result] = await connection.execute<ResultSetHeader>(
    `DELETE FROM owner_email_checks WHERE email_hash=? AND purpose=? AND code_hash=?
       AND attempts < 5 AND sent_at > UTC_TIMESTAMP()-INTERVAL 15 MINUTE`,
    [hashToken(email), purpose, hashToken(`${purpose}:${email}:${code}`)],
  );
  if (result.affectedRows === 1) return true;
  // Callers commit this failed attempt before returning the error.
  await connection.execute(
    `UPDATE owner_email_checks SET attempts=attempts+1
     WHERE email_hash=? AND purpose=? AND attempts < 5
       AND sent_at > UTC_TIMESTAMP()-INTERVAL 15 MINUTE`,
    [hashToken(email), purpose],
  );
  return false;
}
