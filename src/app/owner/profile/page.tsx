import { validReviewLink } from "@/lib/google-review";
import Image from "next/image";
import { qrImage, upiPayee } from "@/lib/upi";
import { Suspense, type CSSProperties } from "react";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { requireEditor } from "@/lib/owner-session";

interface RestaurantProfile extends RowDataPacket {
  name: string;
  address: string;
  phone: string;
  upi_uri: string | null;
  google_review_url: string | null;
}

type PageProps = {
    searchParams: Promise<{ status?: string; setup?: string }>;
};

const fieldStyle: CSSProperties = {
  width: "100%",
  padding: "12px 14px",
  border: "1px solid #96a698",
  borderRadius: 8,
  background: "#fffdf8",
  color: "#213e32",
  font: "inherit",
};

async function saveProfile(form: FormData) {
  "use server";

  const owner = await requireEditor();
  const name = String(form.get("name") ?? "").trim();
  const address = String(form.get("address") ?? "").trim();
  const phone = String(form.get("phone") ?? "").trim();

  const review = String(form.get("review") ?? "").trim();
  if (review && !validReviewLink(review)) {
    redirect(form.get("setup") === "1"
      ? "/owner/profile?setup=1&status=invalid-review"
      : "/owner/profile?status=invalid-review");
  }

  if (!name || name.length > 100 || address.length > 255 || phone.length > 30) {
    redirect(
      form.get("setup") === "1"
        ? "/owner/profile?setup=1&status=invalid"
        : "/owner/profile?status=invalid",
    );
    }

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    await connection.execute(
      "UPDATE restaurants SET name = ? WHERE id = ?",
      [name, owner.restaurant_id],
    );

    await connection.execute(
      `INSERT INTO restaurant_details (restaurant_id, address, phone, google_review_url)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE address = ?, phone = ?, google_review_url = ?`,
      [owner.restaurant_id, address, phone, review || null, address, phone, review || null],
    );

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  revalidatePath("/owner", "layout");
  revalidatePath("/t/[token]", "page");
  if (form.get("setup") === "1") redirect("/owner/prices?status=setup");
  redirect("/owner/profile?status=saved");
}

async function ProfileEditor({ searchParams }: PageProps) {
  const owner = await requireEditor();
  const { status, setup } = await searchParams;
  const isSetup = setup === "1";

  const [rows] = await db.execute<RestaurantProfile[]>(
    `SELECT r.name, d.upi_uri, d.google_review_url,
            COALESCE(d.address, '') AS address,
            COALESCE(d.phone, '') AS phone
     FROM restaurants AS r
     LEFT JOIN restaurant_details AS d ON d.restaurant_id = r.id
     WHERE r.id = ?`,
    [owner.restaurant_id],
  );

  const profile = rows[0];
  if (!profile) throw new Error("Restaurant profile could not be loaded.");

  return (
    <main className="menu-page">
      <header className="menu-header">
        <h1>{profile.name}</h1>
        <p>Owner dashboard</p>
      </header>

      <section className="menu-section">
<h2>{isSetup ? "Step 1 of 2 · Restaurant details" : "Restaurant details"}</h2>
        <form
          action={saveProfile}
          className="menu-card"
          style={{
            display: "grid",
            gridColumn: "1 / -1",
            gap: 12,
            width: "100%",
            maxWidth: 620,
          }}
        >
          {status === "saved" && <p role="status">Restaurant details saved.</p>}
          {status === "invalid" && (
            <p role="alert">Enter a restaurant name and check the field lengths.</p>
          )}
<input type="hidden" name="setup" value={isSetup ? "1" : "0"} />
          <label htmlFor="restaurant-name">Restaurant name</label>
          <input
            id="restaurant-name"
            name="name"
            defaultValue={profile.name}
            maxLength={100}
            required
            style={fieldStyle}
          />

          <label htmlFor="restaurant-address">Address (optional)</label>
          <textarea
            id="restaurant-address"
            name="address"
            defaultValue={profile.address}
            maxLength={255}
            rows={3}
            style={fieldStyle}
          />

          <label htmlFor="restaurant-phone">Customer contact number (optional)</label>
          <input
            id="restaurant-phone"
            name="phone"
            type="tel"
            defaultValue={profile.phone}
            maxLength={30}
            style={fieldStyle}
          />

          <label htmlFor="review">Google review link (optional)</label>
          <input id="review" name="review" type="url" maxLength={2048}
            defaultValue={profile.google_review_url ?? ""}
            placeholder="https://g.page/r/…/review" aria-describedby="review-help" style={fieldStyle} />
          <small id="review-help">Paste your Google Business Profile review link or Google Maps listing. Guests see it after service. Clear the field to remove it.</small>
          {status === "invalid-review" && (
            <p role="alert">Use a valid HTTPS Google review or Maps link.</p>
          )}
          {profile.google_review_url && validReviewLink(profile.google_review_url) && (
            <a href={profile.google_review_url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }}>
              Check saved Google link ↗
            </a>
          )}

          <button
            type="submit"
            style={{
              minHeight: 44,
              border: 0,
              borderRadius: 8,
              background: "#214c3e",
              color: "white",
              font: "inherit",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
{isSetup ? "Save and set up menu" : "Save restaurant details"}          </button>

          
        </form>
      </section>
      {!isSetup && <section className="menu-section" id="upi">
        <h2>UPI payments</h2>
        <div className="menu-card" style={{ gridColumn: "1 / -1", gridTemplateColumns: "1fr", maxWidth: 620 }}>
          {status === "upi-saved" && <p role="status">QR saved. Verify the payee below.</p>}
          {status === "upi-removed" && <p role="status">UPI QR removed.</p>}
          {status === "upi-large" && <p role="alert">Choose an image up to 8 MB.</p>}
          {status === "upi-invalid" && <p role="alert">Couldn’t read a reusable UPI QR. Upload a clear PNG, JPG or WebP with no fixed payment amount.</p>}
          {profile.upi_uri && (
            <>
              <Image src={await qrImage(profile.upi_uri)} width={200} height={200} unoptimized alt="Current UPI QR" />
              <strong style={{ overflowWrap: "anywhere" }}>Payee · {upiPayee(profile.upi_uri)}</strong>
              <form action="/owner/profile/upi" method="post">
                <button name="intent" value="remove">Remove QR</button>
              </form>
            </>
          )}
          <form action="/owner/profile/upi" method="post" encType="multipart/form-data"
            style={{ display: "grid", gap: 12, minWidth: 0 }}>
            <label htmlFor="qr">Restaurant UPI QR · PNG, JPG or WebP up to 8 MB</label>
            <p>Use a reusable QR without a fixed amount. It appears on all unpaid customer bills.</p>
            <input style={fieldStyle} id="qr" type="file" name="qr" accept="image/png,image/jpeg,image/webp" required />
            <button>{profile.upi_uri ? "Replace UPI QR" : "Upload UPI QR"}</button>
          </form>
        </div>
      </section>}
    </main>
  );
}

export default function ProfilePage(props: PageProps) {
  return (
    <Suspense fallback={<p>Loading restaurant details…</p>}>
      <ProfileEditor {...props} />
    </Suspense>
  );
}