"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn } from "../actions";

export default function OwnerLoginPage() {
  const [message, formAction, pending] = useActionState(signIn, "");

  return (
    <main className="menu-page">
      <header className="menu-header">
        <h1>Owner sign in</h1>
      </header>

      <form
        action={formAction}
        style={{
          display: "grid",
          gap: 16,
          maxWidth: 420,
          margin: "32px auto",
          padding: 24,
          background: "#fffdf8",
          border: "1px solid #deddd0",
          borderRadius: 12,
        }}
      >
        <label htmlFor="email">Owner email</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          style={{ padding: 10, fontSize: 16 }}
        />

        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          style={{ padding: 10, fontSize: 16 }}
        />

        {message && <p role="alert">{message}</p>}

        <button
          type="submit"
          disabled={pending}
          style={{
            padding: 12,
            background: "#214c3e",
            color: "white",
            border: 0,
            borderRadius: 8,
            fontSize: 16,
          }}
        >
          {pending ? "Signing in…" : "Sign in"}
        </button>
        <Link href="/owner/recover" style={{ textAlign: "center", textDecoration: "underline" }}>Forgot password?</Link>
        <Link href="/owner/register" style={{ textAlign: "center", textDecoration: "underline" }}>
          Create restaurant account
        </Link>
        <Link href="/staff/login" style={{textAlign:"center", textDecoration:"underline"}}>Staff sign in</Link>
      </form>
    </main>
  );
}