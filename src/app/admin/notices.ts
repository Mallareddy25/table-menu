"use server";
import { redirect } from "next/navigation";
import nodemailer from "nodemailer";
import type { RowDataPacket, ResultSetHeader } from "mysql2";
import { requireAdmin } from "@/lib/admin-session";
import { db } from "@/lib/db";
import { accessDate, accessFor } from "@/lib/access";

export async function announce(form:FormData) {
  await requireAdmin();
  const message=String(form.get("message")??"").trim();
  if(message.length>500 || (!message && form.get("clear")!=="yes")) redirect("/admin?notice=invalid");
  await db.execute("INSERT INTO platform_news(id,message,published_at) VALUES(1,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE message=?,published_at=UTC_TIMESTAMP()",[message,message]);
  redirect("/admin?notice=saved");
}

export async function remind(form:FormData) {
  await requireAdmin();
  const id=Number(form.get("owner"));
  if(!Number.isSafeInteger(id)||id<1||form.get("confirm")!=="yes") redirect("/admin?notice=invalid");
  const [[owner]]=await db.execute<RowDataPacket[]>(
    "SELECT email,restaurant_id,UNIX_TIMESTAMP() clock FROM restaurant_owners JOIN verified_owners ON owner_id=id WHERE id=?",[id]);
  if(!owner) redirect("/admin?notice=invalid");
  const access=await accessFor(owner.restaurant_id);
  if(!["Free trial","Paid"].includes(access.status)||access.end>owner.clock+604800 || access.end!==Number(form.get("end")))
    redirect("/admin?notice=invalid");
  const {SMTP_HOST,SMTP_PORT,SMTP_USER,SMTP_PASSWORD,SMTP_FROM}=process.env;
  if(!SMTP_HOST||!SMTP_USER||!SMTP_PASSWORD||!SMTP_FROM) redirect("/admin?notice=mail");
  const [claim]=await db.execute<ResultSetHeader>(
    "INSERT IGNORE INTO renewal_notices VALUES(?,?,UTC_TIMESTAMP())",[id,access.end]);
  if(!claim.affectedRows) redirect("/admin?notice=already");
  try {
    const port=Number(SMTP_PORT||587);
    await nodemailer.createTransport({host:SMTP_HOST,port,secure:port===465,requireTLS:true,
      auth:{user:SMTP_USER,pass:SMTP_PASSWORD}}).sendMail({from:SMTP_FROM,to:owner.email,
      subject:"Your Table Menu renewal date",
      text:"Your current Table Menu term ends on "+accessDate(access.end)+" IST. Sign in and open Subscription to review renewal options. No automatic payment will be taken."});
  } catch {
    await db.execute("DELETE FROM renewal_notices WHERE owner_id=? AND due_at=?",[id,access.end]);
    redirect("/admin?notice=mail");
  }
  redirect("/admin?notice=sent");
}
