import MenuVisibility from "../MenuVisibility";
import { parseOptions, type Choices, money } from "@/lib/pricing";
import DishSearch from "@/app/DishSearch";
import { Suspense, type CSSProperties } from "react";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { ResultSetHeader, RowDataPacket } from "mysql2";

import { db } from "@/lib/db";
import { requireEditor } from "@/lib/owner-session";
import DishSubmit, { SaveButton } from "./DishSubmit";
import DishPhotoForm from "./DishPhotoForm";

interface Dish extends RowDataPacket {
  id: number;
  name: string;
  category: string;
  description: string;
  price: string;
  diet: string;
  choices: Choices | null;
  restore: string | null;
  is_available: number;
  image_url: string | null;
}

type PageProps = {
  searchParams: Promise<{ status?: string }>;
};

const pricePattern = /^\d{1,8}(\.\d{1,2})?$/;

const fieldStyle: CSSProperties = {
  width: "100%",
  minWidth: 0,
  padding: "10px 12px",
  border: "1px solid #96a698",
  borderRadius: 8,
  background: "#fffdf8",
  color: "#213e32",
  font: "inherit",
};

const buttonStyle: CSSProperties = {
  minHeight: 44,
  padding: "10px 16px",
  border: "1px solid #214c3e",
  borderRadius: 8,
  background: "#214c3e",
  color: "white",
  font: "inherit",
  fontWeight: 600,
  cursor: "pointer",
};

const messages = new Map([
  ["options","Use up to six unique options per field, one per line, like Large: 80."],
  ["setup", "Step 2 of 2 · Add your first dish. When your menu is ready, open Menu → Table QR codes."],
  ["added", "Dish added to your menu."],
  ["saved", "Dish saved."],
  ["deleted", "Dish deleted. Existing orders keep their original details."],
  ["removed", "Photo removed."],
  ["confirm", "Confirm deletion before removing a dish."],
  ["unchanged", "No changes saved. Check the dish and try again."],
  ["invalid-dish", "Check the dish name, category, description, and price."],
  ["photo-saved", "Dish photo saved."],
  ["photo-large", "Choose a photo of 8 MB or less."],
  ["photo-invalid", "Choose a JPG, PNG, or WebP image. For an iPhone HEIC photo, export it as JPEG."],
  ["photo-missing", "This dish could not be found in your restaurant’s menu."],
]);

function validDish(id: number) {
  return Number.isSafeInteger(id) && id > 0 && id <= 4294967295;
}

function refreshMenu() {
  revalidatePath("/owner");
  revalidatePath("/owner/prices");
  revalidatePath("/t/[token]", "page");
}

async function saveDish(id: number | null, form: FormData) {
  "use server";

  const owner = await requireEditor();
  if (id !== null && !validDish(id)) redirect("/owner/prices?status=invalid-dish");
  const name = String(form.get("name") ?? "").trim();
  const category = String(form.get("category") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  const price = String(form.get("price") ?? "").trim();

  if (
    !name || name.length > 100 ||
    !category || category.length > 60 ||
    description.length > 255 ||
    !pricePattern.test(price)
  ) {
    redirect("/owner/prices?status=invalid-dish");
  }

  const diet=String(form.get("diet") || "unspecified");
  const restore=String(form.get("restore") || "");
  if(!["veg","non-veg","unspecified"].includes(diet) ||
     (restore && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(restore) || !Number.isFinite(Date.parse(restore+"Z")) || new Date(restore+"Z").toISOString().slice(0,16)!==restore || Number(restore.slice(0,4))<1001))) {
    redirect("/owner/prices?status=invalid-dish");
  }
  let choices:string;
  try {
    choices=JSON.stringify({variants:parseOptions(String(form.get("variants")??"")),extras:parseOptions(String(form.get("extras")??""))});
  } catch { redirect("/owner/prices?status=options"); }
  if (id === null) {
    await db.execute(
      `INSERT INTO menu_items (restaurant_id, name, category, description, price,diet,choices,available_after,is_available)
       VALUES (?, ?, ?, ?, ?,?,?,DATE_SUB(?,INTERVAL 330 MINUTE),?)`,
      [owner.restaurant_id, name, category, description, price,diet,choices,restore||null,restore?0:1],
    );
  } else {
    const [result] = await db.execute<ResultSetHeader>(
      `UPDATE menu_items SET name = ?, category = ?, description = ?, price = ?,diet=?,choices=?,
       is_available=IF(? IS NOT NULL,0,IF(available_after<=UTC_TIMESTAMP(),1,is_available)),
       available_after=DATE_SUB(?,INTERVAL 330 MINUTE)
       WHERE id = ? AND restaurant_id = ?`,
      [name, category, description, price,diet,choices,restore||null,restore||null,id,owner.restaurant_id],
    );
    if (!result.affectedRows) redirect("/owner/prices?status=unchanged");
  }
  refreshMenu();
  redirect(id === null ? "/owner/prices?status=added" : "/owner/prices?status=saved");
}

async function removeDishData(id: number, form: FormData) {
  "use server";

  const owner = await requireEditor();
  const intent = form.get("intent");
  if (!validDish(id) || (intent !== "photo" && intent !== "delete")) {
    redirect("/owner/prices?status=invalid-dish");
  }
  if (intent === "delete" && form.get("confirm") !== "yes") {
    redirect("/owner/prices?status=confirm");
  }
  const [result] = await db.execute<ResultSetHeader>(
    intent === "photo"
      ? "UPDATE menu_items SET image_url = NULL, photo_webp = NULL WHERE id = ? AND restaurant_id = ?"
      : "DELETE FROM menu_items WHERE id = ? AND restaurant_id = ?",
    [id, owner.restaurant_id],
  );
  if (!result.affectedRows) redirect("/owner/prices?status=photo-missing");
  refreshMenu();
  redirect(intent === "photo" ? "/owner/prices?status=removed" : "/owner/prices?status=deleted");
}

async function setAvailability(dishId: number, available: boolean) {
  "use server";

  const owner = await requireEditor();

  if (!validDish(dishId) || typeof available !== "boolean") {
    throw new Error("Invalid availability update.");
  }

  await db.execute(
    `UPDATE menu_items
     SET is_available = ?, available_after=NULL
     WHERE id = ? AND restaurant_id = ?`,
    [available ? 1 : 0, dishId, owner.restaurant_id],
  );

  refreshMenu();
  redirect("/owner/prices");
}

function DishForm({ dish }: { dish?: Dish }) {
  const suffix = dish?.id ?? "new";
  return (
    <form
      action={saveDish.bind(null, dish?.id ?? null)}
      style={{ display: "grid", gap: 10, maxWidth: 460, marginTop: 16 }}
    >
      <label htmlFor={`dish-${suffix}-name`}>Dish name</label>
      <input
        id={`dish-${suffix}-name`}
        name="name"
        defaultValue={dish?.name}
        placeholder="Filter Coffee"
        maxLength={100}
        required
        style={fieldStyle}
      />
      <label htmlFor={`dish-${suffix}-category`}>Category</label>
      <input
        id={`dish-${suffix}-category`}
        name="category"
        defaultValue={dish?.category}
        placeholder="Beverages"
        maxLength={60}
        required
        style={fieldStyle}
      />
      <label htmlFor={`dish-${suffix}-description`}>Description (optional)</label>
      <textarea
        id={`dish-${suffix}-description`}
        name="description"
        defaultValue={dish?.description}
        placeholder="Freshly brewed filter coffee served with hot milk."
        maxLength={255}
        rows={2}
        style={fieldStyle}
      />
      <label htmlFor={`dish-${suffix}-price`}>Price (₹)</label>
      <input
        id={`dish-${suffix}-price`}
        name="price"
        defaultValue={dish?.price}
        type="number"
        min="0"
        max="99999999.99"
        step="0.01"
        placeholder="35"
        required
        style={fieldStyle}
      />
      <label>Diet
        <select style={fieldStyle} name="diet" defaultValue={dish?.diet??"unspecified"}>
          <option value="unspecified">Unspecified</option><option value="veg">Vegetarian</option><option value="non-veg">Non-vegetarian</option>
        </select>
      </label>
      {(["variants","extras"] as const).map(k=><label key={k}>
        {k==="variants"?"Variants · full price":"Add-ons · extra charge"} (up to six, one per line)
        <textarea style={fieldStyle} name={k} placeholder={k==="variants"?"Large: 80":"Cheese: 15"}
          defaultValue={dish?.choices?.[k].map(v=>v.name+": "+money(v.price)).join("\n")??""}/>
      </label>)}
      <label>Mark sold out until (IST, optional)
        <input type="datetime-local" name="restore" style={fieldStyle} defaultValue={dish?.restore??""}/>
      </label>
      <DishSubmit editing={!!dish} style={buttonStyle} />
    </form>
  );
}

async function PriceEditor({ searchParams }: PageProps) {
  const owner = await requireEditor();
  const { status } = await searchParams;
  const message = messages.get(status ?? "");

  const [dishes] = await db.query<Dish[]>(
    `SELECT id, name, category, description, price, diet, choices,
       (is_available OR COALESCE(available_after<=UTC_TIMESTAMP(),0)) is_available,
       IF(available_after>UTC_TIMESTAMP(),DATE_FORMAT(available_after+INTERVAL 330 MINUTE,'%Y-%m-%dT%H:%i'),NULL) restore, image_url
     FROM menu_items
     WHERE restaurant_id = ?
     ORDER BY name`,
    [owner.restaurant_id],
  );

  return (
    <main className="menu-page">
      <header className="menu-header">
        <h1>{owner.restaurant_name}</h1>
        <p>Owner dashboard</p>
      </header>

      <section className="menu-section">
        <h2>Manage menu</h2>
        <MenuVisibility access={owner.access} />

        {message && (
          <p role="status" style={{ gridColumn: "1 / -1" }}>
            {message}
          </p>
        )}

        <details
          open={status === "setup"}
          className="menu-card"
          style={{ display: "block", gridColumn: "1 / -1" }}
        >
          <summary style={{ cursor: "pointer", fontWeight: 700 }}>
            + Add dish
          </summary>

          <DishForm />
        </details>

        <DishSearch items={dishes.map((dish) => ({
          id: dish.id,
          name: dish.name,
          category: dish.category,
          card: (
              <article
                className="menu-card"
                style={{ display: "block", minWidth: 0 }}
              >
                <h3>{dish.name}</h3>
                <p>Current price: ₹{dish.price}</p>

                <p>{dish.category} {dish.restore && " · Returns "+dish.restore.replace("T"," ")+" IST"}</p>
                <details style={{ marginTop: 12 }}>
                  <summary style={{ cursor: "pointer", fontWeight: 700 }}>Edit dish</summary>
                  <DishForm dish={dish} />
                </details>
                <form style={{ marginTop: 12 }}>
                  <SaveButton
                    type="submit"
                    formAction={setAvailability.bind(null, dish.id, !dish.is_available)}
                    formNoValidate
                    style={{ ...buttonStyle, background: "#fffdf8", color: "#214c3e" }}
                  >
                    {dish.is_available ? "Mark as sold out" : "Sold out · Make available"}
                  </SaveButton>
                </form>

                <DishPhotoForm
                  id={dish.id}
                  name={dish.name}
                  imageUrl={dish.image_url}
                />
                {dish.image_url && (
                  <form action={removeDishData.bind(null, dish.id)} style={{ marginTop: 8 }}>
                    <button name="intent" value="photo">Remove photo</button>
                  </form>
                )}
                <details style={{ marginTop: 16, color: "#903828" }}>
                  <summary style={{ cursor: "pointer" }}>Delete dish</summary>
                  <form action={removeDishData.bind(null, dish.id)} style={{ display: "grid", gap: 12, marginTop: 12 }}>
                    <label>
                      <input type="checkbox" name="confirm" value="yes" required /> Permanently delete {dish.name} and its photo. Past orders stay unchanged.
                    </label>
                    <button name="intent" value="delete" style={{ background: "#903828" }}>Confirm deletion</button>
                  </form>
                </details>
              </article>
          ),
        }))} />
      </section>
    </main>
  );
}

export default function PricesPage(props: PageProps) {
  return (
    <Suspense fallback={<p>Loading your menu…</p>}>
      <PriceEditor {...props} />
    </Suspense>
  );
}