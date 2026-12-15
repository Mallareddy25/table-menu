"use client";

import { useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./owner-navigation.module.css";

const pages = [
  { href: "/owner", label: "Dashboard" },
  { href: "/owner/orders", label: "Orders" },
  { href: "/owner/kitchen", label: "Kitchen display" },
  { href: "/owner/feedback", label: "Guest feedback" },
  { href: "/owner/sales", label: "Sales" },
  { href: "/owner/subscription", label: "Subscription" },
  { href: "/owner/profile", label: "Restaurant details" },
  { href: "/owner/prices", label: "Manage menu" },
  { href: "/owner/tables", label: "Table QR codes" },
];

export default function OwnerNavigation() {
  const pathname = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);

  // Only show the owner menu on dashboard pages.
  const detailPages = ["/owner/visits", "/owner/team", "/owner/service"];
  if (!detailPages.includes(pathname) && !pages.some((page) => page.href === pathname)) return null;

  return (
    <div className={styles.shell}>
      <button
        type="button"
        className={styles.menuButton}
        aria-haspopup="dialog"
        aria-controls="owner-navigation"
        onClick={() => drawer.current?.showModal()}
      >
        <span aria-hidden="true">☰</span> Menu
      </button>

      <dialog
        ref={drawer}
        id="owner-navigation"
        className={styles.drawer}
        aria-labelledby="owner-navigation-title"
        onClick={(event) => {
          if (event.target === drawer.current) drawer.current?.close();
        }}
      >
        <div className={styles.panel}>
          <header className={styles.heading}>
            <h2 id="owner-navigation-title">Owner menu</h2>
            <button
              type="button"
              className={styles.closeButton}
              aria-label="Close menu"
              onClick={() => drawer.current?.close()}
            >
              ×
            </button>
          </header>

          <nav aria-label="Owner navigation" className={styles.links}>
            {pages.map((page) => (
              <Link
                key={page.href}
                href={page.href}
                aria-current={pathname === page.href ? "page" : undefined}
                onClick={() => drawer.current?.close()}
              >
                {page.label}
              </Link>
            ))}
            <a href="/owner-guide.html" target="_blank" rel="noopener noreferrer"
              onClick={() => drawer.current?.close()}>
              Owner guide &amp; PDF ↗
            </a>
          </nav>
        </div>
      </dialog>
    </div>
  );
}