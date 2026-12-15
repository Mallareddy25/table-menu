import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { accessFor, accessDate, plans } from "@/lib/access";
import { changeSubscription } from "./actions";
import { VerifyOwner } from "../EmailCode";
import { Suspense } from "react";
import { requireOwner } from "@/lib/owner-session";
import dashboard from "../dashboard.module.css";
import styles from "./subscription.module.css";

const { monthly, yearly } = plans;
type Props = { searchParams: Promise<{ notice?: string }> };
const notices = new Map([
  ["published", "Your menu is live. Your 14-day trial has started."],
  ["setup", "Create a table and at least one available dish first."],
  ["unavailable", "Check your email verification and activation status."],
  ["invalid", "Check the plan and enter an 8–40 character payment reference."],
  ["pending", "A payment is already awaiting confirmation."],
  ["submitted", "Payment submitted for review. Do not pay again."],
  ["withdrawn", "Payment request withdrawn."],
  ["cancelled", "Renewal cancelled. Any unconfirmed request was withdrawn."],
]);
const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

async function Subscription({ searchParams }: Props) {
  const owner = await requireOwner();
  const { notice } = await searchParams;
  const access = await accessFor(owner.restaurant_id);
  const [verified] = await db.execute<RowDataPacket[]>(
    "SELECT 1 FROM verified_owners WHERE owner_id=?", [owner.owner_id],
  );
  const [history] = await db.execute<RowDataPacket[]>(
    `SELECT id,term,amount,reference_no,state FROM subscription_payments
     WHERE restaurant_id=? ORDER BY id DESC LIMIT 5`, [owner.restaurant_id],
  );
  const pending = history.find(item => item.state === "pending");
  const upi = process.env.PLATFORM_UPI_ID;

  return (
    <main className={dashboard.page}>
      <header className={`${dashboard.header} ${styles.hero}`}>
        <div>
          <p>{owner.restaurant_name}</p>
          <h1>Subscription</h1>
        </div>
        <span className={styles.badge}>{access.status}</span>
        <div className={styles.summary}>
          {access.published ? (
            <>
              <span>Trial · {accessDate(access.published)} – {accessDate(access.trialEnd)} IST</span>
              <strong>{access.cancelled ? "Term end" : "Renewal due"} · {accessDate(access.end)} IST</strong>
              {!access.cancelled && <span>Grace ends · {accessDate(access.graceEnd)} IST</span>}
            </>
          ) : <span>₹0 due today. Your trial starts only when you publish.</span>}
        </div>
      </header>

      {notice && notices.has(notice) && <p role="status" className={dashboard.panel}>{notices.get(notice)}</p>}
      <section className={dashboard.panel}>
        {access.activation === "suspended" ? (
          <p>Your restaurant is suspended. Contact the platform administrator to restore access.</p>
        ) : !verified.length ? (
          <>
            <h2 className={dashboard.panelTitle}>Verify your owner email</h2>
            <VerifyOwner email={owner.email} />
          </>
        ) : access.activation === "pending" ? (
          <p>Set up your dishes and table codes while the administrator activates your restaurant.</p>
        ) : !access.published ? (
          <form action={changeSubscription} className={styles.action}>
            <p>{access.pilot ? "Your existing menu stays live during the free pilot. Publishing ends the pilot and starts your one-time trial." :
              "Publish after creating a dish and table QR. Customers can then order."}</p>
            <button name="intent" value="publish">Publish QR menu and start 14-day trial</button>
          </form>
        ) : (
          <>
            {!access.editable && <p role="alert">New orders and editing are paused. Customers can still view your menu. Renew to resume.</p>}
            {pending ? (
              <form action={changeSubscription} className={styles.action}>
                <p>Awaiting admin confirmation for ₹{pending.amount} · {pending.reference_no}</p>
                <input type="hidden" name="payment" value={pending.id} />
                <button name="intent" value="withdraw">Withdraw request</button>
              </form>
            ) : upi ? (
              <form action={changeSubscription} className={styles.action}>
                <h2 className={dashboard.panelTitle}>Renew by UPI</h2>
                <p>Send the exact plan amount to the platform UPI ID <strong>{upi}</strong>. Confirm the payee before paying.</p>
                <select name="term" aria-label="Renewal term">
                  <option value="monthly">Monthly · ₹{monthly}</option>
                  <option value="yearly">Yearly · ₹{yearly}</option>
                </select>
                <label htmlFor="ref">Payment reference from your UPI app</label>
                <input id="ref" name="reference" required pattern="[a-zA-Z0-9]{8,40}" maxLength={40} />
                <button name="intent" value="submit">Submit for admin confirmation</button>
              </form>
            ) : <p>Platform UPI details are not configured. Contact the administrator before paying.</p>}
            {!access.cancelled && (
              <details className={styles.cancel}>
                <summary>Cancel subscription</summary>
                <form action={changeSubscription} className={styles.action}>
                  <label><input required type="checkbox" name="confirm" value="yes" /> Keep access only until the current term ends. This removes grace and withdraws any pending request.</label>
                  <button name="intent" value="cancel">Confirm cancellation</button>
                </form>
              </details>
            )}
          </>
        )}
      </section>
      {history.length > 0 && (
        <section className={dashboard.panel}>
          <h2 className={dashboard.panelTitle}>Recent renewal requests</h2>
          {history.map(item => <p key={item.id}>₹{item.amount} · {item.term} · {item.reference_no} · {item.state}</p>)}
        </section>
      )}
      <section className={styles.plan} aria-labelledby="plan-title">
        <div className={styles.overview}>
          <p className={styles.eyebrow}>Subscription pricing</p>
          <h2 id="plan-title">Founding Plan</h2>
          <p>One plan for your restaurant. You keep 100% of food sales with no platform commission.</p>
          <ul>
            <li>Restaurant profile and contact details</li>
            <li>Menu management and dish photos</li>
            <li>Individual QR codes for each table</li>
          </ul>
        </div>
        <div className={styles.prices}>
          <div className={styles.price}>
            <h3>Monthly</h3>
            <p><strong>{rupees.format(monthly)}</strong> / month</p>
          </div>
          <div className={styles.price}>
            <h3>Yearly</h3>
            <p><strong>{rupees.format(yearly)}</strong> / year</p>
            <span>Save {rupees.format(monthly * 12 - yearly)} · 2 months free</span>
          </div>
          <p>Manual renewal only. No automatic charges.</p>
        </div>
      </section>

      <section aria-labelledby="terms-title">
        <h2 className={dashboard.heading} id="terms-title">Plan terms</h2>
        <dl className={styles.terms}>
          <div>
            <dt>14-day free trial</dt>
            <dd>The trial will start when your QR menu goes live. Creating a table QR code won’t start the clock.</dd>
          </div>
          <div>
            <dt>Manual UPI renewal</dt>
            <dd>You’ll pay the platform by UPI and submit the payment reference for admin confirmation. No automatic debits.</dd>
          </div>
          <div>
            <dt>When access expires</dt>
            <dd>After a three-day grace period, ordering and editing will pause until renewal. Guests can still view the QR menu, and your data stays saved.</dd>
          </div>
        </dl>
      </section>
    </main>
  );
}

export default function SubscriptionPage(props: Props) {
  return <Suspense fallback={<p className={dashboard.page}>Loading subscription…</p>}><Subscription {...props} /></Suspense>;
}
