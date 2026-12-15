import MenuVisibility from "../MenuVisibility";
import Link from "next/link";
import Image from "next/image";
import styles from "./tables.module.css";

type Card = {
  number: number;
  url: string;
  image: string;
};

type Props = {
  name: string;
  cards: Card[];
  access: React.ComponentProps<typeof MenuVisibility>["access"];
  status?: string;
  createTable: (form: FormData) => Promise<void>;
};

const notices: Record<string, string> = {
  created: "Table created. Your QR code is below.",
  exists: "This table already has a QR code. You can download it below.",
  invalid: "Enter a whole table number from 1 to 65535.",
};

export default function TablesPanel({
  name,
  cards,
  access,
  status,
  createTable,
}: Props) {
  const used = new Set(cards.map((card) => card.number));
  let nextNumber = 1;

  while (used.has(nextNumber)) {
    nextNumber++;
  }

  const notice =
    status && Object.prototype.hasOwnProperty.call(notices, status)
      ? notices[status]
      : undefined;

  return (
    <main className={styles.page}>
      <header className={styles.bar}>
        <div className={styles.barInner}>
          <span className={styles.brand}>{name}</span>
          
        </div>
      </header>

      <div className={styles.content}>
        <h1 className={styles.title}>Table QR codes</h1>
        <MenuVisibility access={access} />

        <form className={styles.toolbar} action={createTable}>
          <label htmlFor="new-table-number">Table number</label>
          <input
            key={nextNumber}
            id="new-table-number"
            name="tableNumber"
            type="number"
            min="1"
            max="65535"
            defaultValue={nextNumber <= 65535 ? nextNumber : undefined}
            required
          />
          <button type="submit">Create table</button>
        </form>

        {notice && (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        )}

        <h2 className={styles.subtitle}>
          Your tables <span>{cards.length}</span>
        </h2>

        {cards.length === 0 && (
          <p>Create your first table above to generate its QR code.</p>
        )}

        <div className={styles.grid}>
          {cards.map((card) => (
            <article className={styles.card} key={card.number}>
              <div className={styles.ticket}>
                <div className={styles.identity}>
                  <span className={styles.ticketBrand}>{name}</span>
                  <h3 className={styles.tableName}>
                    <span>Table</span>
                    <strong>{String(card.number).padStart(2, "0")}</strong>
                  </h3>
                </div>

                <Image unoptimized
                  className={styles.qr}
                  src={card.image}
                  width={160}
                  height={160}
                  alt={`Menu QR code for ${name}, table ${card.number}`}
                />
              </div>

              <div className={styles.actions}>
                <a
                  className={styles.download}
                  href={card.image}
                  download={`${name}-table-${card.number}.png`}
                  aria-label={`Download QR for table ${card.number}`}
                >
                  Download QR
                </a>
                <a
                  className={styles.open}
                  href={card.url}
                  aria-label={`Open menu for table ${card.number}`}
                >
                  Open menu
                </a>
              </div>
            </article>
          ))}
        </div>
        <footer style={{ marginTop: 28 }}>
          <Link href="/owner/subscription" style={{ textDecoration: "underline" }}>
            Publication and trial settings →
          </Link>
        </footer>
      </div>
    </main>
  );
}