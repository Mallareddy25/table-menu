import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import QRCode from "qrcode";
import type { RowDataPacket } from "mysql2";

import { db } from "@/lib/db";
import { requireEditor } from "@/lib/owner-session";
import TablesPanel from "./TablesPanel";

type PageProps = {
  searchParams: Promise<{ status?: string }>;
};

interface DiningTable extends RowDataPacket {
  table_number: number;
  qr_token: string;
}

async function createTable(form: FormData) {
  "use server";

  const owner = await requireEditor();
  const tableNumber = Number(form.get("tableNumber"));

  if (
    !Number.isInteger(tableNumber) ||
    tableNumber < 1 ||
    tableNumber > 65535
  ) {
    redirect("/owner/tables?status=invalid");
  }

  try {
    await db.execute(
      `INSERT INTO dining_tables (restaurant_id, table_number, qr_token)
       VALUES (?, ?, ?)`,
      [owner.restaurant_id, tableNumber, randomUUID()],
    );
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    ) {
      redirect("/owner/tables?status=exists");
    }

    throw error;
  }

  revalidatePath("/owner/tables");
  redirect("/owner/tables?status=created");
}

async function TableManager({ searchParams }: PageProps) {
  const owner = await requireEditor();
  const { status } = await searchParams;
  const baseUrl = process.env.MENU_BASE_URL || process.env.URL;

  if (!baseUrl) {
    return <p>Add MENU_BASE_URL to .env.local and save the file.</p>;
  }

  const [tables] = await db.execute<DiningTable[]>(
    `SELECT table_number, qr_token
     FROM dining_tables
     WHERE restaurant_id = ?
     ORDER BY table_number`,
    [owner.restaurant_id],
  );

  const cards = await Promise.all(
    tables.map(async (table) => {
      const url = new URL(`/t/${table.qr_token}`, baseUrl).href;
      const image = await QRCode.toDataURL(url, {
        width: 400,
        margin: 4,
      });

      return { number: table.table_number, url, image };
    }),
  );

  return (
    <TablesPanel
      name={owner.restaurant_name}
      cards={cards}
      access={owner.access}
      status={status}
      createTable={createTable}
    />
  );
}

export default function TablesPage(props: PageProps) {
  return (
    <Suspense fallback={<p>Loading your tables…</p>}>
      <TableManager {...props} />
    </Suspense>
  );
}