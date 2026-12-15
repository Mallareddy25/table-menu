"use client";

import Image from "next/image";
import { useRef } from "react";
import styles from "./upi.module.css";
import orders from "@/app/owner/orders/orders.module.css";

type Props = { restaurant: string; total: string; image: string; payee: string };

export default function UpiPayment({ restaurant, total, image, payee }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className={orders.button} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        Pay ₹{total} with UPI
      </button>
      <dialog className={styles.dialog} ref={dialog} aria-labelledby="upi-title">
        <header className={orders.row}>
          <h2 id="upi-title">Pay ₹{total}</h2>
          <button aria-label="Close UPI QR" className={orders.button} onClick={() => dialog.current?.close()}>×</button>
        </header>
        <strong>{restaurant}</strong>
        <p>{payee}</p>
        <Image src={image} width={300} height={300} unoptimized alt={`UPI QR for ${restaurant}`} />
        <a href={image} download="restaurant-upi.png">Save QR image</a>
        <p>Scan this code or import the saved image in your UPI app. Check the payee and enter ₹{total}.</p>
        <p>Show the payment confirmation to staff. If you’ve already paid, don’t pay again.</p>
      </dialog>
    </>
  );
}
