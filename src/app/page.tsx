import Link from "next/link";
import styles from "./page.module.css";

export default function Home() {
  return (
    <main className={styles.page}>
      <div className={styles.intro}>
        <h1>Table Menu</h1>
        <p>Dining in? Scan the QR code at your table to see the menu.</p>
        <div className={styles.ctas}>
          <Link className={styles.primary} href="/owner/login">Owner sign in</Link>
          <Link className={styles.secondary} href="/owner/register">Create restaurant account</Link>
        </div>
      </div>
    </main>
  );
}
