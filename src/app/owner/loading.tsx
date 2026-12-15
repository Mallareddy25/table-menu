import styles from "./dashboard.module.css";

export default function Loading() {
  return <main className={styles.page}><p className={styles.panel} role="status">Loading…</p></main>;
}
