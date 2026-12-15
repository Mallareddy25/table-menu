"use client";
import { useState, type ReactNode } from "react";
import styles from "./theme.module.css";

export default function GuestLayout({children}:{children:ReactNode}) {
  const [dark,setDark]=useState<boolean>();
  return <div className={styles.guest} data-dark={dark}>
    <button className={styles.toggle} onClick={()=>setDark(!(dark??matchMedia("(prefers-color-scheme: dark)").matches))}>
      Switch light / dark
    </button>
    {children}
  </div>;
}
