"use client";

import { useActionState } from "react";
import { adminSignIn } from "../actions";
import styles from "../../owner/register/register.module.css";

export default function AdminLogin() {
  const [error, action, pending] = useActionState(adminSignIn, "");
  return (
    <main className="menu-page">
      <header className="menu-header">
        <h1>Platform admin</h1>
      </header>
      <form className={styles.form} action={action}>
        <label htmlFor="email">Administrator email</label>
        <input id="email" name="email" type="email" autoComplete="username" required />
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
        {error && <p role="alert">{error}</p>}
        <button disabled={pending}>{pending ? "Signing in…" : "Sign in to admin"}</button>
      </form>
    </main>
  );
}
