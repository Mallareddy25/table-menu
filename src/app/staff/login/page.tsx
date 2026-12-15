"use client";
import { useActionState } from "react";
import { staffLogin } from "../../owner/team/actions";
import styles from "../../owner/register/register.module.css";

export default function Login() {
  const [error,action,pending] = useActionState(staffLogin,"");
  return <main className="menu-page"><form action={action} className={styles.form}>
    <h1>Staff sign in</h1>
    <label htmlFor="username">Username</label><input id="username" name="username" autoComplete="username" required />
    <label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required />
    {error && <p role="alert">{error}</p>}<button disabled={pending}>Sign in</button>
  </form></main>;
}
