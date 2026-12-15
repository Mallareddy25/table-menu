import sharp from "sharp";
import jsQR from "jsqr";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireEditor } from "@/lib/owner-session";
import { qrImage, upiPayee } from "@/lib/upi";

function back(status: string) {
  return new Response(null, {
    status: 303,
    headers: { Location: `/owner/profile?status=${status}#upi` },
  });
}

const limit = 8 * 1024 * 1024;

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.get("host")) {
    return new Response(null, { status: 403 });
  }
  const owner = await requireEditor();
  if (Number(request.headers.get("content-length")) > limit + 65536) return back("upi-large");
  const form = await request.formData();
  if (form.get("intent") === "remove") {
    await db.execute("UPDATE restaurant_details SET upi_uri = NULL WHERE restaurant_id = ?", [owner.restaurant_id]);
    revalidatePath("/owner/profile");
    return back("upi-removed");
  }

  const file = form.get("qr");
  if (!(file instanceof File) || !file.size) return back("upi-invalid");
  if (file.size > limit) return back("upi-large");

  let uri: string;
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 50_000_000 });
    const { format } = await image.metadata();
    if (!["jpeg", "png", "webp"].includes(format)) return back("upi-invalid");
    const { data, info } = await image.rotate()
      .resize(1400, 1400, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "white" }).toColourspace("srgb").ensureAlpha()
      .raw().toBuffer({ resolveWithObject: true });
    const code = jsQR(new Uint8ClampedArray(data), info.width, info.height);
    if (!code || !upiPayee(code.data)) return back("upi-invalid");
    uri = code.data;
    // Verify the exact payment URI can be rendered before replacing a working QR.
    await qrImage(uri);
  } catch {
    return back("upi-invalid");
  }

  await db.execute(
    `INSERT INTO restaurant_details (restaurant_id, upi_uri) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE upi_uri = ?`,
    [owner.restaurant_id, uri, uri],
  );
  revalidatePath("/owner/profile");
  return back("upi-saved");
}
