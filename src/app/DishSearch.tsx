"use client";

import { useState, type ReactNode } from "react";
import styles from "./DishSearch.module.css";

type Item = { id: number; name: string; category: string; card: ReactNode };

export default function DishSearch({ items, search="Search" }: { items: Item[]; search?:string }) {
  const [query, setQuery] = useState("");
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = items.map(({ name, category }) => {
    const text = `${name} ${category}`.toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  const count = matches.filter(Boolean).length;

  if (!items.length) return null;

  return (
    <>
      <form
        role="search"
        className={styles.search}
        onSubmit={(event) => {
          event.preventDefault();
          event.currentTarget.querySelector("input")?.blur();
        }}
      >
        <input
          type="search"
          aria-label="Search dishes by name or category"
          placeholder={search==="Search"?"Dish or category":search}
          enterKeyHint="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="submit">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="10" cy="10" r="7" />
            <path d="m15 15 6 6" />
          </svg>
          {search}
        </button>
        {query.trim() && (
          <div className={styles.results}>
            <span role="status">{count ? `${count} ${count === 1 ? "dish" : "dishes"} found` : "No matching dishes"}</span>
            <button type="button" onClick={() => setQuery("")}>Clear</button>
          </div>
        )}
      </form>
      {items.map(({ id, card }, index) => (
        <div key={id} hidden={!matches[index]} className={styles.item}>
          {card}
        </div>
      ))}
    </>
  );
}
