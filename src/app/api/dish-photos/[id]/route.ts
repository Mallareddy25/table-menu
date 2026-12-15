import { accessFor } from "@/lib/access";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { requireOwner, requireEditor } from "@/lib/owner-session";

type RouteContext = {
  params: Promise<{ id: string }>;
};

interface PhotoRow extends RowDataPacket {
  photo_webp: Buffer;
  restaurant_id: number;
}

const maxFileBytes = 8 * 1024 * 1024;

function backToMenu(status: string) {
  return new Response(null, {
    status: 303,
    headers: { Location: `/owner/prices?status=${status}` },
  });
}

function validDishId(value: string) {
  return /^\d+$/.test(value) &&
    Number(value) >= 1 &&
    Number(value) <= 4294967295;
}

// The owner submits the photo from Manage menu.
export async function POST(request: Request, { params }: RouteContext) {
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== request.headers.get("host")) {
    return new Response("Invalid request origin.", { status: 403 });
  }

  const owner = await requireEditor();
  const { id } = await params;

  if (!validDishId(id)) return backToMenu("photo-missing");

  const contentLength = Number(request.headers.get("content-length"));
  if (contentLength > maxFileBytes + 64 * 1024) {
    return backToMenu("photo-large");
  }

  const form = await request.formData();
  const file = form.get("photo");

  if (!(file instanceof File) || file.size === 0) {
    return backToMenu("photo-invalid");
  }
  if (file.size > maxFileBytes) return backToMenu("photo-large");

  let photo: Buffer;

  try {
    const input = Buffer.from(await file.arrayBuffer());
    const image = sharp(input, { limitInputPixels: 55_000_000 });
    const metadata = await image.metadata();

    if (!["jpeg", "png", "webp"].includes(metadata.format ?? "")) {
      return backToMenu("photo-invalid");
    }

    photo = await image
      .rotate()
      .resize({
        width: 1000,
        height: 1000,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    return backToMenu("photo-invalid");
  }

  const imageUrl = `/api/dish-photos/${id}?v=${randomUUID()}`;

  const [result] = await db.execute<ResultSetHeader>(
    `UPDATE menu_items
     SET photo_webp = ?, image_url = ?
     WHERE id = ? AND restaurant_id = ?`,
    [photo, imageUrl, Number(id), owner.restaurant_id],
  );

  return backToMenu(result.affectedRows ? "photo-saved" : "photo-missing");
}

// The owner page and the customer's QR menu use this to display the photo.
export async function GET(request: Request, { params }: RouteContext) {
  const { id } = await params;

  if (!validDishId(id)) return new Response(null, { status: 404 });

  const table = new URL(request.url).searchParams.get("table");
  const [rows] = table
    ? await db.execute<PhotoRow[]>(
        `SELECT m.restaurant_id, m.photo_webp FROM menu_items m
         JOIN dining_tables t ON t.restaurant_id = m.restaurant_id
         WHERE m.id = ? AND t.qr_token = ? AND (m.is_available = TRUE OR m.available_after<=UTC_TIMESTAMP())
           AND m.photo_webp IS NOT NULL`,
        [Number(id), table],
      )
    : await db.execute<PhotoRow[]>(
        `SELECT photo_webp FROM menu_items
         WHERE id = ? AND restaurant_id = ? AND photo_webp IS NOT NULL`,
        [Number(id), (await requireOwner()).restaurant_id],
      );

  if (!rows.length || (table && !(await accessFor(rows[0].restaurant_id)).visible)) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(rows[0].photo_webp), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}