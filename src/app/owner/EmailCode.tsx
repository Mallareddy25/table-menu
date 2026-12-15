"use client";

import { useActionState, useState, type ReactNode } from "react";
import { registerOwner, requestCode, resetPassword, verifyOwner } from "./actions";
import styles from "./register/register.module.css";

type Props = {
  mode: "register" | "reset" | "verify";
  email?: string;
  children?: ReactNode;
};

export function EmailCode({ mode, email, children }: Props) {
  const [address, setAddress] = useState(email ?? "");
  const [confirm, setConfirm] = useState("");
  const [sending, setSending] = useState(false);
  const [requested, setRequested] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, action, pending] = useActionState(
    mode === "register" ? registerOwner : mode === "reset" ? resetPassword : verifyOwner, "",
  );
  const matches = address.trim().toLowerCase() === confirm.trim().toLowerCase();
  const ready = matches && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address.trim());
  const busy = pending || sending;

  function clearRequest() {
    setRequested(false);
    setNotice("");
  }

  async function send() {
    if (!ready || busy) return;
    setSending(true);
    const data = new FormData();
    data.set("email", address);
    data.set("confirmEmail", confirm);
    data.set("purpose", mode === "reset" ? "reset" : "verify");
    try {
      const result = await requestCode("", data);
      setNotice(result.message);
      if (result.ok) setRequested(true);
    } catch {
      setNotice("Could not request a code. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form className={styles.form} action={action} onSubmit={event => {
      if (!requested || !ready || busy) event.preventDefault();
      if (!requested) void send();
    }}>
      <label htmlFor="email">Owner email</label>
      <input id="email" name="email" type="email" autoComplete="email" required maxLength={254}
        value={address} readOnly={!!email || busy}
        onChange={event => { setAddress(event.target.value); clearRequest(); }} />
      <label htmlFor="confirm-email">Confirm owner email</label>
      <input id="confirm-email" name="confirmEmail" type="email" autoComplete="off" required maxLength={254}
        value={confirm} readOnly={busy} aria-invalid={!!confirm && !matches}
        onChange={event => { setConfirm(event.target.value); clearRequest(); }} />
      {confirm && !matches && <small role="alert">The email addresses don’t match.</small>}
      {ready && (
        <button type={requested ? "button" : "submit"} disabled={busy}
          onClick={requested ? send : undefined}>
          {sending ? "Sending…" : requested ? "Resend code" : "Email me a code"}
        </button>
      )}
      {notice && <p role="status">{notice}</p>}
      {requested && ready && (
        <>
          <label htmlFor="code">Six-digit email code</label>
          <input id="code" name="code" required autoComplete="one-time-code" inputMode="numeric"
            pattern="[0-9]{6}" maxLength={6} placeholder="Valid for 15 minutes" />
          {mode === "register" && (
            <>
              <label htmlFor="name">Restaurant name</label>
              <input id="name" name="name" autoComplete="organization" required maxLength={100} />
            </>
          )}
          {mode !== "verify" && (
            <>
              <label htmlFor="password">{mode === "reset" ? "New password" : "Password"}</label>
              <input id="password" name="password" type="password" autoComplete="new-password"
                required minLength={12} maxLength={256} aria-describedby="password-help" />
              <small id="password-help">Use 12 to 256 characters.</small>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button disabled={busy}>
            {pending ? "Please wait…" : mode === "register" ? "Create restaurant account" :
              mode === "reset" ? "Reset password and return to sign in" : "Verify email"}
          </button>
        </>
      )}
      {children}
    </form>
  );
}

export function VerifyOwner({ email }: { email: string }) {
  return <EmailCode mode="verify" email={email} />;
}
