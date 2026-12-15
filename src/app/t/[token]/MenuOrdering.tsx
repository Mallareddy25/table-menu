"use client";

import Image from "next/image";
import DishSearch from "@/app/DishSearch";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { copy, History, remember } from "./MenuTools";
import { selection, money, bill, type Choices, type Settings } from "@/lib/pricing";
import ui from "@/app/owner/operations.module.css";
import { checkCoupon, callWaiter, placeOrder } from "./actions";
import styles from "./MenuOrdering.module.css";

type Dish = {
  id: number;
  name: string;
  category: string;
  diet:string; choices:Choices|null;
  description: string;
  price: string;
  image_url: string | null;
};

type Props = {
  token: string;
  dishes: Dish[];
  ordering: boolean;
  settings:Omit<Settings,"coupon">; hasCoupon:boolean; managed:boolean; paused:string;
};

export default function MenuOrdering({ token, dishes, ordering,settings,hasCoupon,managed,paused }: Props) {
  const [lang,setLang]=useState<keyof typeof copy>("en");
  const t=copy[lang];
  const [category,setCategory]=useState("");
  const [coupon,setCoupon]=useState("");
  const [verified,setVerified]=useState("");
  const [checking,setChecking]=useState(false);
  const code=coupon.trim().toUpperCase();
  async function applyCoupon(){
    setChecking(true);
    try {
      const valid=await checkCoupon(token,code);
      setVerified(valid?code:"");
      setMessage(valid?"Coupon applied.":"Invalid coupon.");
    } catch { setMessage("Could not check coupon. Try again."); }
    finally { setChecking(false); }
  }
  const [pin,setPin]=useState("");
  const [notes,setNotes]=useState("");
  const [waiter,setWaiter]=useState("");
  const [save,setSave]=useState(false);
  const [variants,setVariants]=useState<Record<number,string>>({});
  const [extras,setExtras]=useState<Record<number,string[]>>({});
  function chosen(d:Dish) {
    return selection(d.price,d.choices,variants[d.id]??"",extras[d.id]??[])!;
  }
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState<{ id: string; href: string }>();
  const [sending, setSending] = useState(false);

  const requestKey = useRef("");
  const submitting = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let previous = window.scrollY;
    function handleScroll() {
      // Ignore small movements and Safari's overscroll bounce.
      const bottom = document.documentElement.scrollHeight - window.innerHeight;
      const y = Math.max(0, Math.min(window.scrollY, bottom));
      if (y > 0 && Math.abs(y - previous) < 6) return;
      setHidden(y > previous && y > 0);
      previous = y;
    }

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const cart = dishes
    .filter((dish) => (quantities[dish.id] ?? 0) > 0)
    .map((dish) => ({
      ...dish,
      quantity: quantities[dish.id],
      option:chosen(dish), lineTotal: chosen(dish).amount * quantities[dish.id],
    }));

  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cart.reduce((sum, item) => sum + item.lineTotal, 0);
  const {total,tax,service,discount}=bill(subtotal,{...settings,coupon:hasCoupon?verified||"required":""},coupon);
  const pinInput=managed && <label>{t.pin}<input inputMode="numeric" autoComplete="off" maxLength={6} value={pin}
    onChange={e=>setPin(e.target.value.replace(/\D/g,""))}/></label>;

  function changeQuantity(id: number, amount: number) {
    if (submitting.current) return;
    requestKey.current = "";
    setMessage("");
    setQuantities((current) => {
      const updated = Math.max(0, Math.min(20, (current[id] ?? 0) + amount));
      return { ...current, [id]: updated };
    });
  }

  async function submitOrder() {
    if (cart.length === 0 || submitting.current) return;

    submitting.current = true;
    setSending(true);
    setMessage("");

    try {
      if (!requestKey.current) {
        const bytes = crypto.getRandomValues(new Uint8Array(32));
        requestKey.current = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      }
      const result = await placeOrder(
        token,
        cart.map(({ id, quantity }) => ({ id, quantity,variant:variants[id],extras:extras[id] })),
        requestKey.current,
        {pin,coupon,instructions:notes,expected:total},
      );

      if (!result.success) {
        setMessage(result.error);
      } else {
        requestKey.current = "";
        setQuantities({});
        if(save) remember(token,result.orderId,result.trackingKey);
        setNotes(""); setCoupon(""); setVerified("");
        setReceipt({ id: result.orderId, href: `/t/${token}/order/${result.trackingKey}` });
      }
    } catch {
      setMessage("Could not place the order. Please try again.");
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }

  const confirmation = receipt && (
    <p role="status" className={styles.receipt}>
      Order #{receipt.id} received.{" "}
      <Link href={receipt.href} prefetch={false}>{t.track} →</Link>
    </p>
  );

  return (
    <div className={styles.layout} lang={lang}>
      <div className={ui.bar}>
        <select aria-label="Language" value={lang} onChange={e=>setLang(e.target.value as keyof typeof copy)}>
          <option value="en">English</option><option value="te">తెలుగు</option><option value="hi">हिन्दी</option>
        </select>
        <History token={token} label={t.history}/>
      </div>
      {settings.opens && <p>{settings.opens} – {settings.closes} IST</p>}
      {settings.eta>0 && <p>Preparation · about {settings.eta} min</p>}
      {ordering && <div className={ui.bar}>
        {pinInput}
        <button type="button" onClick={async()=>setWaiter(await callWaiter(token,pin))}>{t.call}</button>
        <span role="status">{waiter}</span>
      </div>}
      {confirmation}
      {!ordering && <p role="status" className={styles.receipt}>{paused || "Online ordering is paused. Please order with staff."}</p>}
      {ordering && <button
        type="button"
        className={styles.cartToggle}
        data-hidden={hidden}
        aria-label={`Open cart, ${count} ${count === 1 ? "item" : "items"}`}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24"
          fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 3h3l3 12h11l3-9H6" />
          <circle cx="9" cy="20" r="1.3" />
          <circle cx="18" cy="20" r="1.3" />
        </svg>
        <span>{count}</span>
      </button>}

      <section className={styles.menu}>
        <h2>{t.menu}</h2>
        <div className={ui.bar}>
          <select aria-label="Category" value={category} onChange={e=>setCategory(e.target.value)}>
            <option value="">{t.all}</option>
            {Array.from(new Set(dishes.map(d=>d.category))).map(c=><option key={c}>{c}</option>)}
          </select>
        </div>

        {dishes.length === 0 && <p>No dishes are available right now.</p>}

        <DishSearch search={t.search} items={dishes.filter(d=>!category || d.category===category).map((dish) => ({
          id: dish.id,
          name: dish.name,
          category: dish.category,
          card: (
              <article className={styles.dish}>
                {dish.image_url && (
                  <Image unoptimized width={150} height={130} className={styles.photo} src={dish.image_url} alt={dish.name} />
                )}

                <div className={styles.details}>
                  <h3>{dish.name}</h3>
                  <p>{dish.description}</p>
                  <small>{dish.category} {dish.diet==="veg"?" · 🟢 "+t.veg:dish.diet==="non-veg"?" · 🔴 "+t.meat:""}</small>
                  {!!dish.choices?.variants.length && <select className={styles.choice} aria-label={dish.name+" size"} disabled={sending}
                    value={variants[dish.id]??""} onChange={e=>{requestKey.current="";setVariants({...variants,[dish.id]:e.target.value});}}>
                    <option value="">{t.standard} · ₹{dish.price}</option>
                    {dish.choices.variants.map(v=><option key={v.name} value={v.name}>{v.name} · ₹{money(v.price)}</option>)}
                  </select>}
                  {dish.choices?.extras.map(a=>{
                    const selected=extras[dish.id]??[];
                    return <label key={a.name}><input type="checkbox" disabled={sending} checked={selected.includes(a.name)}
                      onChange={e=>{requestKey.current="";setExtras({...extras,[dish.id]:e.target.checked?[...selected,a.name]:selected.filter(n=>n!==a.name)});}}/> {a.name} +₹{money(a.price)}</label>;
                  })}
                  <strong>₹{money(chosen(dish).amount)}</strong>

                  {ordering && <div className={styles.quantity}>
                    <button type="button" onClick={() => changeQuantity(dish.id, -1)}>
                      −
                    </button>
                    <span>{quantities[dish.id] ?? 0}</span>
                    <button type="button" onClick={() => changeQuantity(dish.id, 1)}>
                      +
                    </button>
                  </div>}
                </div>
              </article>
          ),
        }))} />
      </section>

      <dialog ref={dialog} className={styles.cart} aria-labelledby="cart-title">
        <div className={styles.cartHeader}>
          <h2 id="cart-title">{t.cart}</h2>
          <button type="button" aria-label="Close cart" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </div>

        {cart.length === 0 ? (
          <p>{t.empty}</p>
        ) : (
          <>
            {cart.map((item) => (
              <div className={styles.cartItem} key={item.id}>
                <span>{item.name} {item.option.label} × {item.quantity}</span>
                <strong>₹{money(item.lineTotal)}</strong>
              </div>
            ))}

            <div className={ui.form}>
              {pinInput}
              <label>{t.notes}<textarea disabled={sending} value={notes} maxLength={300} onChange={e=>setNotes(e.target.value)}/></label>
              {hasCoupon && <label>{t.coupon}<input value={coupon} maxLength={32} disabled={sending||checking} onChange={e=>{setCoupon(e.target.value);setVerified("");setMessage("");}}/>
                {code && code!==verified && <button type="button" disabled={checking||sending} onClick={applyCoupon}>{checking?"Checking…":"Apply coupon"}</button>}</label>}
              {discount>0 && <p>{t.discount} −₹{money(discount)}</p>}
              {service>0 && <p>{t.service} ₹{money(service)}</p>}
              {tax>0 && <p>{t.tax} ₹{money(tax)}</p>}
              <label><span><input type="checkbox" checked={save} onChange={e=>setSave(e.target.checked)}/> Save this bill on this device</span></label>
            </div>
            <div className={styles.total}>
              <span>{t.total}</span>
              <strong>₹{money(total)}</strong>
            </div>

            <button
              className={styles.orderButton}
              type="button"
              onClick={submitOrder}
              disabled={sending||checking||code!==verified}
            >
              {sending ? "Sending…" : t.order}
            </button>
          </>
        )}

        {confirmation}
        {message && <p role="status">{message}</p>}
      </dialog>
    </div>
  );
}
