"use client";

import { useActionState } from "react";
import { markPaid, updateOrder } from "./actions";
import { steps, type ActiveStatus } from "./workflow";
import styles from "./orders.module.css";

export function OrderControls({ id, status, paid }: { id: string; status: ActiveStatus; paid: boolean }) {
  const [error, action, pending] = useActionState(updateOrder.bind(null, id, status), "");

  return (
    <form action={action} className={styles.controls}>
      <button className={styles.button} disabled={pending} name="intent" value="advance">
        {pending ? "Saving…" : steps[status].label}
      </button>
      {!paid && <button
        className={styles.cancel}
        disabled={pending}
        name="intent"
        value="cancel"
        onClick={(event) => {
          if (!window.confirm(`Cancel order #${id}?`)) event.preventDefault();
        }}
      >
        Cancel order
      </button>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

export function PaymentForm({ id, total }: { id: string; total: string }) {
  const [error, action, pending] = useActionState(markPaid.bind(null, id), "");
  return (
    <form className={styles.controls} action={action}
      onSubmit={(event) => {
        const method = new FormData(event.currentTarget).get("method");
        if (!window.confirm(`Received ₹${total} by ${method} for order #${id}? Paid orders cannot be cancelled.`)) {
          event.preventDefault();
        }
      }}>
      <select className={styles.method} name="method" required defaultValue="" aria-label="Payment method">
        <option value="" disabled>Payment method</option>
        <option value="cash">Cash</option>
        <option value="upi">UPI</option>
        <option value="card">Card</option>
        <option value="other">Other</option>
      </select>
      <button className={styles.button} disabled={pending}>{pending ? "Saving…" : "Mark paid"}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
