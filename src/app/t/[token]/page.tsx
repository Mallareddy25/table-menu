import { defaults, isOpen, type Settings, type Choices } from "@/lib/pricing";
import Image from "next/image";
import { accessFromEnrollment, enrollmentColumns, type Enrollment } from "@/lib/access";
import { notFound } from "next/navigation";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import MenuOrdering from "./MenuOrdering";

interface DiningTable extends RowDataPacket {
  restaurant_id: number;
  restaurant_name: string;
  table_number: number;
  service_settings:Settings|null;
  managed:number;
  visit:number|null;
  address: string | null;
  phone: string | null;
}

interface MenuItem extends RowDataPacket {
  id: number;
  name: string;
  category: string;
  description: string;
  price: string;
  diet:string;
  choices:Choices|null;
  image_url: string | null;
}

type PageProps = {
  params: Promise<{ token: string }>;
};

export default async function TableMenuPage({ params }: PageProps) {
  const { token } = await params;

  const [tables] = await db.execute<(DiningTable & Enrollment)[]>(
    ` SELECT t.restaurant_id, t.table_number, r.name AS restaurant_name,
            d.address, d.phone, d.service_settings, t.managed,v.id visit, ${enrollmentColumns}
     FROM dining_tables AS t
     JOIN restaurants AS r ON r.id = t.restaurant_id
     LEFT JOIN restaurant_details AS d ON d.restaurant_id = r.id
     LEFT JOIN restaurant_access a ON a.restaurant_id = r.id
     LEFT JOIN dining_visits v ON v.active_table=t.id
     WHERE t.qr_token = ?
     LIMIT 1`,
    [token],
  );

  const table = tables[0];

  if (!table) {
    notFound();
  }

  const access = accessFromEnrollment(table.activation ? table : undefined);
  if (!access.visible) {
    return <main className="menu-page"><h1>Menu unavailable</h1><p>Please ask restaurant staff.</p></main>;
  }

  const [dishes] = await db.query<MenuItem[]>(
    `SELECT id, name, category, description, price, image_url, diet, choices
     FROM menu_items
     WHERE restaurant_id = ? AND (is_available=TRUE OR available_after<=UTC_TIMESTAMP())
     ORDER BY category, name`,
    [table.restaurant_id],
  );

  const settings:Settings={...defaults,...table.service_settings};
  const open=isOpen(settings,new Date());
  const {coupon,...publicSettings}=settings;
  return (
    <main className="menu-page">
      {settings.cover && <Image unoptimized referrerPolicy="no-referrer" src={settings.cover} width={960} height={240} alt="" style={{display:"block",margin:"0 auto 12px",width:"100%",maxWidth:960,objectFit:"cover",borderRadius:16}}/>}
      <header className="menu-header">
        {settings.logo && <Image unoptimized referrerPolicy="no-referrer" src={settings.logo} width={64} height={64} alt="" style={{objectFit:"cover",borderRadius:12}}/>}
        <h1>{table.restaurant_name}</h1>
        <p>Table {String(table.table_number).padStart(2, "0")}</p>
      </header>
            {(table.address || table.phone) && (
        <address
          aria-label="Restaurant contact details"
          style={{
            display: "grid",
            gap: 6,
            marginTop: 16,
            color: "#365246",
            fontStyle: "normal",
          }}
        >
          {table.address && <span>{table.address}</span>}
          {table.phone && (
            <a
              href={`tel:${table.phone.replace(/[^\d+]/g, "")}`}
              style={{ textDecoration: "underline" }}
            >
              Call {table.phone}
            </a>
          )}
        </address>
      )}

<MenuOrdering
  ordering={access.ordering && open && (!table.managed || !!table.visit)}
  settings={publicSettings} hasCoupon={!!coupon} managed={!!table.managed}
  paused={!open?"Outside ordering hours":table.managed && !table.visit?"Ask staff to open a table session.":""}
  token={token}
  dishes={dishes.map((dish) => ({
    id: Number(dish.id),
    name: dish.name,
    category: dish.category, diet:dish.diet, choices:dish.choices,
    description: dish.description,
    price: String(dish.price),
    image_url: dish.image_url?.startsWith("/api/dish-photos/")
      ? `${dish.image_url}${dish.image_url.includes("?") ? "&" : "?"}table=${encodeURIComponent(token)}`
      : dish.image_url,
  }))}
/>    </main>
  );
}