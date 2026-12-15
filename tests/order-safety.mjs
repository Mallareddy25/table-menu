// Run on a private, disposable, socket-only MySQL instance (see database/RECOVERY.md).
// Do not load .env.local or use the app pool. Create an empty schema for every run.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import ts from "typescript";
import { renderToStaticMarkup } from "react-dom/server";
import mysql from "mysql2/promise";

const loadDependency = createRequire(import.meta.url);
const socketPath = process.argv[2];
assert(socketPath && fs.statSync(socketPath).isSocket(), "Supply a disposable MySQL socket");
const database = "table_menu_check_" + randomBytes(6).toString("hex");
const options = { socketPath, user: "root" };
const key = () => randomBytes(32).toString("hex");

async function prepare() {
  const setup = await mysql.createConnection({ ...options, multipleStatements: true });
  try {
    const [[server]] = await setup.query("SELECT @@skip_networking AS isolated, @@datadir AS dir");
    assert.equal(server.isolated, 1);
    assert(fs.realpathSync(server.dir).startsWith(fs.realpathSync(tmpdir()) + "/") ||
      fs.realpathSync(server.dir).startsWith("/private/tmp/"));
    await setup.query("CREATE DATABASE ?? CHARACTER SET utf8mb4", [database]);
    await setup.changeUser({ ...options, database });
    const schema = fs.readFileSync("database/schema.sql", "utf8");
    const start = schema.indexOf("CREATE TABLE restaurants");
    assert(start >= 0);
    await setup.query(schema.slice(start));
    for (const file of fs.readdirSync("database").filter(f => /^\d+.*\.sql$/.test(f)).sort()) {
      const sql = fs.readFileSync("database/" + file, "utf8").replace(/^USE table_menu;/i, "");
      assert(!/^\s*(USE|DROP DATABASE)\b/im.test(sql));
      await setup.query(sql);
    }
  } finally {
    await setup.end();
  }
}

async function check(db) {
  // Use real SQL, credentials and session lookup. Simulate Next request context.
  let cookie;
  let delivered;
  let admin = false;
  Object.assign(process.env, { SMTP_HOST: "smtp.invalid", SMTP_USER: "test", SMTP_PASSWORD: key(),
    SMTP_FROM: "mail@example.test", PLATFORM_UPI_ID: "sandbox@test" });
  const modules = {
    "@/lib/db": { db },
    "@/lib/admin-session": { requireAdmin: async () => { if (!admin) throw Error("forbidden"); } },
    nodemailer: { createTransport: () => ({ sendMail: async ({ text }) => {
      if(text.includes("term ends")) return;
      delivered = text.match(/code is ([0-9]{6})\./)[1];
    } }) },
    "next/cache": { revalidatePath() {} },
    "next/navigation": { redirect(url) { throw Error(url); } },
    "next/headers": { cookies: async () => ({
      get: () => ({ value: cookie }),
      delete: () => { cookie = null; },
      set: (_, value) => { cookie = value; },
    }) },
    "@/app/DishSearch": {},
    "./DishPhotoForm": {},
    "./DishSubmit": {},
    "../MenuVisibility": {},
  };
  function load(file, expose = "") {
    const source = fs.readFileSync("src/" + file, "utf8") + "\n" + expose;
    const { outputText } = ts.transpileModule(source, { compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } });
    const exports = {};
    new Function("exports", "require", outputText)(exports, name => modules[name] ?? loadDependency(name));
    return exports;
  }
  const { accessFor } = modules["@/lib/access"] = load("lib/access.ts");
  modules["@/lib/pricing"] = load("lib/pricing.ts");
  modules["@/lib/table-service"] = load("lib/table-service.ts");
  const session = modules["@/lib/owner-session"] = load("lib/owner-session.ts");
  modules["@/lib/email-code"] = load("lib/email-code.ts");
  const { manageRestaurant } = load("app/admin/manage.ts");
  const { changeSubscription } = load("app/owner/subscription/actions.ts");
  modules["./workflow"] = load("app/owner/orders/workflow.ts");
  const { registerOwner, requestCode, resetPassword, signIn } = load("app/owner/actions.ts");
  const menu = load("app/owner/prices/page.tsx", "export { saveDish, removeDishData, setAvailability };");
  const { placeOrder, callWaiter, checkCoupon } = load("app/t/[token]/actions.ts");
  const { updateOrder, markPaid } = load("app/owner/orders/actions.ts");
  const form = values => new Map(Object.entries(values));
  const dish = form({ name: "Tea", category: "Drinks", price: "12.45" });

  async function register(name) {
    const account = form({ name, email: name + "@example.test", confirmEmail: name + "@example.test", password: key() });
    assert.match(await registerOwner("", account), /verification code/);
    const email = account.get("email");
    const mismatch = form({ email, confirmEmail: "other@example.test", purpose: "verify" });
    assert.equal((await requestCode("", mismatch)).ok, false);
    await requestCode("", form({ email, confirmEmail: email, purpose: "verify" }));
    const wrong = delivered === "000000" ? "000001" : "000000";
    account.set("code", wrong);
    for (let i = 0; i < 5; i++) assert.match(await registerOwner("", account), /verification code/);
    account.set("code", delivered);
    assert.match(await registerOwner("", account), /verification code/);
    await db.query("UPDATE owner_email_checks SET sent_at=UTC_TIMESTAMP()-INTERVAL 2 MINUTE");
    await requestCode("", form({ email, confirmEmail: email, purpose: "verify" }));
    account.set("code", delivered);
    await assert.rejects(registerOwner("", account), /profile/);
    assert.match(await registerOwner("", account), /verification code/);
    await db.query("UPDATE owner_email_checks SET sent_at=UTC_TIMESTAMP()-INTERVAL 2 MINUTE");
    await requestCode("", form({ email, confirmEmail: email, purpose: "verify" }));
    account.set("code", delivered);
    assert.match(await registerOwner("", account), /already exists/);
    const { restaurant_id: restaurant } = await session.requireOwner();
    const token = randomUUID();
    await db.execute("INSERT INTO dining_tables (restaurant_id,table_number,qr_token) VALUES (?,1,?)", [restaurant, token]);
    await assert.rejects(menu.saveDish(null, dish), /added/);
    const [[{ id }]] = await db.execute("SELECT id FROM menu_items WHERE restaurant_id=?", [restaurant]);
    assert.equal((await accessFor(restaurant)).status, "Awaiting activation");
    assert((await placeOrder(token, [{ id, quantity: 1 }], key())).error);
    const activate = form({ restaurant: String(restaurant), intent: "activate" });
    await assert.rejects(manageRestaurant(activate), /forbidden/);
    admin = true;
    await assert.rejects(manageRestaurant(activate), /saved/);
    admin = false;
    assert.equal((await accessFor(restaurant)).status, "Draft");
    await assert.rejects(changeSubscription(form({ intent: "publish" })), /published/);
    const trial = await accessFor(restaurant);
    assert.equal(trial.trialEnd - trial.published, 14 * 86400);
    await assert.rejects(changeSubscription(form({ intent: "publish" })), /unavailable/);
    return { cookie, token, id, restaurant, email };
  }
  const a = await register("alpha");
  const coffee = form({name:"Coffee",category:"Bevarages",price:"40",diet:"veg",restore:"",variants:"",extras:""});
  await assert.rejects(menu.saveDish(null,coffee), /added/);
  const [[savedCoffee]] = await db.execute("SELECT id,price,diet FROM menu_items WHERE restaurant_id=? AND name='Coffee'", [a.restaurant]);
  assert.equal(savedCoffee.price, "40.00");
  assert.equal(savedCoffee.diet, "veg");
  await assert.rejects(menu.removeDishData(savedCoffee.id,form({intent:"delete",confirm:"yes"})), /deleted/);
  const b = await register("beta");
  const remove = form({ intent: "delete", confirm: "yes" });
  const edit = form({ name: "New", category: "Other", price: "30" });
  await assert.rejects(menu.saveDish(a.id, edit), /unchanged/);
  await assert.rejects(menu.removeDishData(a.id, remove), /missing/);
  await assert.rejects(menu.setAvailability(a.id, false), /prices/);
  const item = { id: a.id, quantity: 2, price: 0 };
  const send = (request = key()) => placeOrder(a.token, [item], request);
  for (const items of [[], [null], [item,item], [{ ...item, quantity: 21 }],
    [{ ...item, quantity: 0.5 }], [{ ...item, id: b.id }]]) {
    assert((await placeOrder(a.token, items, key())).error);
  }
  const request = key();
  const retries = await Promise.all(Array.from({ length: 6 }, () => send(request)));
  const { orderId, trackingKey } = retries[0];
  assert(orderId && trackingKey);
  for (const retry of retries) assert.deepEqual(retry, retries[0]);
  assert((await placeOrder(a.token, [{ ...item, quantity: 1 }], request)).error);
  const [[order]] = await db.query("SELECT COUNT(*) n, SUM(total) total FROM orders");
  assert.equal(order.n, 1);
  assert.equal(order.total, "24.90");
  const update = (status, intent = "advance") => updateOrder(orderId, status, "", form({ intent }));
  const pay = method => markPaid(orderId, "", form({ method }));
  assert(await update("new"));
  assert(await pay("upi"));
  cookie = a.cookie;
  assert(await update("ready"));
  assert(await update("invalid"));
  assert(await update("new", "served"));
  assert(await pay("invalid"));
  assert.equal(await update("new"), "");
  assert(await update("new"));
  const payments = await Promise.all([pay("upi"), pay("cash")]);
  assert.equal(payments.filter(message => message === "").length, 1);
  assert(await update("accepted", "cancel"));
  for (const state of ["accepted", "preparing", "ready"]) assert.equal(await update(state), "");
  assert(await update("served", "cancel"));
  const burst = await Promise.all(Array.from({ length: 7 }, () => send()));
  assert.equal(burst.filter(r => r.success).length, 4);
  assert.equal(burst.filter(r => r.error?.includes("Wait a minute")).length, 3);
  assert.deepEqual(await send(request), retries[0]);
  const cancelled = burst.find(r => r.success).orderId;
  assert.equal(await updateOrder(cancelled, "new", "", form({ intent: "cancel" })), "");
  assert(await markPaid(cancelled, "", form({ method: "card" })));
  await assert.rejects(menu.saveDish(a.id, edit), /saved/);
  await assert.rejects(menu.removeDishData(a.id, form({ intent: "delete" })), /confirm/);
  await assert.rejects(menu.removeDishData(a.id, remove), /deleted/);
  const [[history]] = await db.execute("SELECT dish_name,unit_price,menu_item_id FROM order_items WHERE order_id=?", [orderId]);
  assert.deepEqual([history.dish_name, history.unit_price, history.menu_item_id], ["Tea", "12.45", null]);
  assert((await placeOrder(b.token, [{ id: b.id, quantity: 1 }], key())).success);
  const id = b.restaurant;
  cookie = b.cookie;
  const manage = async (intent, payment = "", result = /saved/) => {
    admin = true;
    try {
      await assert.rejects(manageRestaurant(form({ restaurant: String(id), intent, payment: String(payment), received: "yes" })), result);
    } finally { admin = false; }
  };
  const renew = async (term, reference) => {
    await assert.rejects(changeSubscription(form({ intent: "submit", term, reference })), /submitted/);
    const [[payment]] = await db.execute("SELECT id FROM subscription_payments WHERE pending_restaurant=?", [id]);
    return payment.id;
  };
  await manage("suspend");
  assert.equal((await accessFor(id)).visible, false);
  await assert.rejects(menu.saveDish(b.id, edit), /subscription/);
  await manage("restore");
  assert.equal((await accessFor(id)).status, "Free trial");
  await db.execute("UPDATE restaurant_access SET published_at=UTC_TIMESTAMP()-INTERVAL 15 DAY WHERE restaurant_id=?", [id]);
  assert.equal((await accessFor(id)).status, "Grace period");
  await db.execute("UPDATE restaurant_access SET published_at=UTC_TIMESTAMP()-INTERVAL 18 DAY WHERE restaurant_id=?", [id]);
  const expired = await accessFor(id);
  assert(expired.visible && !expired.editable && !expired.ordering);
  assert((await placeOrder(b.token, [{ id: b.id, quantity: 1 }], key())).error);
  await assert.rejects(menu.saveDish(b.id, edit), /subscription/);
  const payment = await renew("monthly", "TEST000001");
  await manage("confirm", payment);
  const paid = await accessFor(id);
  assert.equal(paid.status, "Paid");
  await manage("confirm", payment, /stale/);
  assert.equal((await accessFor(id)).end, paid.end);
  const duplicate = await renew("monthly", "TEST000001");
  await manage("confirm", duplicate, /duplicate/);
  await manage("reject", duplicate);
  await assert.rejects(changeSubscription(form({ intent: "cancel", confirm: "yes" })), /cancelled/);
  assert((await accessFor(id)).cancelled);
  await manage("confirm", await renew("yearly", "TEST000002"));
  assert((await accessFor(id)).end >= paid.end + 365 * 86400);
  const credentials = form({ email: b.email, confirmEmail: b.email, password: key(), purpose: "reset" });
  await requestCode("", credentials);
  credentials.set("code", delivered);
  await assert.rejects(resetPassword("", credentials), /login/);
  cookie = b.cookie;
  await assert.rejects(session.requireOwner(), /login/);
  assert.match(await resetPassword("", credentials), /expired/);
  await assert.rejects(signIn("", credentials), /profile/);
  assert.equal((await session.requireOwner()).restaurant_id, id);
  modules["@/lib/google-review"] = load("lib/google-review.ts");
  modules["@/lib/upi"] = load("lib/upi.ts");
  modules["@/app/OrderRefresh"] = { OrderRefresh: "button" };
  modules["./UpiPayment"] = {};
  modules["next/link"] = "a";
  modules["@/app/owner/dashboard.module.css"] = {};
  modules["@/app/owner/orders/orders.module.css"] = {};
  const { saveProfile } = load("app/owner/profile/page.tsx", "export { saveProfile };");
  modules["@/app/owner/BoardTools"] = { PrintBill: () => null, Split: () => null };
  modules["@/app/owner/operations.module.css"] = {};
  modules["./feedback"] = load("app/t/[token]/order/[key]/feedback.ts");
  const { Bill } = load("app/t/[token]/order/[key]/page.tsx", "export { Bill };");
  const betaCookie = cookie;
  const saveReview = review => saveProfile(form({ name: "Cafe", review }));
  const receipt = async () => renderToStaticMarkup(await Bill({ params: { token: a.token, key: trackingKey } }));
  await assert.rejects(saveReview("https://g.page/r/beta/review"), /saved/);
  assert(!(await receipt()).includes("Leave a Google review"));
  cookie = a.cookie;
  await assert.rejects(saveReview("https://g.page.example.test/r/alpha/review"), /invalid-review/);
  await assert.rejects(saveReview("https://g.page/r/alpha/review"), /saved/);
  assert((await receipt()).includes("https://g.page/r/alpha/review"));
  assert(!renderToStaticMarkup(await Bill({ params: { token: a.token, key: burst.find(r => r.success).trackingKey } })).includes("Leave a Google review"));
  await assert.rejects(saveReview(""), /saved/);
  assert(!(await receipt()).includes("Leave a Google review"));
  const { feedback } = modules["./feedback"];
  await feedback(b.token,trackingKey,form({rating:"1"}));
  await feedback(a.token,trackingKey,form({rating:"5",feedback:"Great"}));
  assert.equal((await db.query("SELECT rating FROM orders WHERE id=?",[orderId]))[0][0].rating,5);
  const { staffLogin,manageStaff } = load("app/owner/team/actions.ts");
  const { tableAction } = load("app/owner/visits/actions.ts");
  const [[table]]=await db.query("SELECT id FROM dining_tables WHERE qr_token=?",[b.token]);
  const act=(intent,data={})=>tableAction(form({table:String(table.id),intent,...data}));
  await assert.rejects(act("open"),/error/);
  const staff={};
  for(const role of ["waiter","kitchen","cashier"]){
    cookie=betaCookie;
    const account=form({role,username:role,password:key()});
    await assert.rejects(manageStaff(account),/team$/);
    await assert.rejects(staffLogin("",account),/staff$/);
    staff[role]=cookie;
    await assert.rejects(session.requireOwner(),/login/);
  }
  cookie=staff.waiter;
  await assert.rejects(act("open"),/visits$/);
  const [[visit]]=await db.query("SELECT id,pin FROM dining_visits WHERE active_table=?",[table.id]);
  cookie=betaCookie;
  modules["../dashboard.module.css"]={};
  modules["../operations.module.css"]={};
  const {save}=load("app/owner/service/page.tsx","export {save};");
  await assert.rejects(save(form({tax:5,service:10,discount:10,coupon:"SAVE"})),/saved/);
  const options=form({name:"Tea",category:"Tea",price:"40",diet:"veg",variants:"Large: 80",extras:"Milk: 20",restore:"2035-01-01T10:00"});
  await assert.rejects(menu.saveDish(b.id,options),/saved/);
  const [[timed]]=await db.query("SELECT DATE_FORMAT(available_after,'%H:%i') restored FROM menu_items WHERE id=?",[b.id]);
  assert.equal(timed.restored,"04:30");
  assert((await placeOrder(b.token,[{id:b.id,quantity:1}],key(),{pin:visit.pin})).error);
  await assert.rejects(menu.setAvailability(b.id,true),/prices/);
  assert(await checkCoupon(b.token,"SAVE"));
  assert.equal(await checkCoupon(a.token,"SAVE"),false);
  const cart=[{id:b.id,quantity:1,variant:"Large",extras:["Milk"]}];
  const submit=pin=>placeOrder(b.token,cart,key(),{pin,coupon:"SAVE",expected:10350});
  assert((await submit("000000")).error);
  assert.match(await callWaiter(b.token,visit.pin),/notified/);
  await assert.rejects(act("respond"),/visits$/);
  for(let n=0;n<2;n++){
    const ticket=await submit(visit.pin);
    assert(ticket.success,ticket.error);
    const step=status=>updateOrder(ticket.orderId,status,"",form({intent:"advance"}));
    cookie=staff.cashier;
    assert(await step("new"));
    cookie=staff.kitchen;
    for(const status of ["new","accepted","preparing"]) assert.equal(await step(status),"");
    assert(await step("ready"));
    cookie=staff.waiter;
    assert.equal(await step("ready"),"");
  }
  const settle=balance=>act("settle",{visit:String(visit.id),balance,method:"cash",received:"yes"});
  await assert.rejects(settle("20700"),/error/);
  cookie=staff.cashier;
  await assert.rejects(settle("10350"),/error/);
  await assert.rejects(settle("20700"),/visits$/);
  assert((await submit(visit.pin)).error);
  assert.equal((await db.query("SELECT SUM(total) total FROM orders WHERE visit_id=? AND payment_status='paid'",[visit.id]))[0][0].total,"207.00");
  modules["../dashboard.module.css"]={};
  const summary=load("app/owner/sales/SalesSummary.tsx").default;
  const sales=renderToStaticMarkup(await summary({restaurantId:id,range:{start:0,end:Math.floor(Date.now()/1000)+86400,label:"Test"}}));
  assert(sales.includes("207.00"));
  const notices=modules["./notices"]=load("app/admin/notices.ts");
  await assert.rejects(notices.announce(form({message:"Hello"})),/forbidden/);
  admin=true;
  await assert.rejects(notices.announce(form({message:"Hello"})),/saved/);
  await db.execute("UPDATE restaurant_access SET paid_until=UTC_TIMESTAMP()+INTERVAL 2 DAY WHERE restaurant_id=?",[id]);
  const [[owner]]=await db.execute("SELECT id FROM restaurant_owners WHERE restaurant_id=?",[id]);
  const reminder=form({owner:owner.id,confirm:"yes",end:(await accessFor(id)).end});
  await assert.rejects(notices.remind(reminder),/sent/);
  await assert.rejects(notices.remind(reminder),/already/);
  modules["./actions"]={adminSignOut:()=>{}};
  modules["./manage"]={manageRestaurant};
  modules["../owner/dashboard.module.css"]={};
  modules["../owner/operations.module.css"]={};
  modules["./directory.module.css"]={};
  const {Directory}=load("app/admin/page.tsx","export { Directory };");
  const directory=renderToStaticMarkup(await Directory({searchParams:{filter:"Due within 7 days"}}));
  assert(directory.includes(b.email) && !directory.includes(a.email));
  admin=false;
  await assert.rejects(Directory({searchParams:{}}),/forbidden/);
  modules["./owner-session"] = session;
  modules["./db"] = { db };
  const realAdmin = modules["@/lib/admin-session"] = load("lib/admin-session.ts");
  const auth = load("app/admin/actions.ts");
  const secret = key();
  const address = "platform@example.test";
  process.env.PLATFORM_ADMIN_EMAIL = address;
  process.env.PLATFORM_ADMIN_HASH_B64 = Buffer.from(await loadDependency("argon2").hash(secret)).toString("base64");
  await assert.rejects(realAdmin.requireAdmin(), /login/);
  assert.match(await auth.adminSignIn("", form({email:address,password:key()})), /Invalid/);
  assert.match(await auth.adminSignIn("", form({email:b.email,password:secret})), /Invalid/);
  await assert.rejects(auth.adminSignIn("", form({email:address,password:secret})), /admin$/);
  assert.equal((await realAdmin.requireAdmin()).email,address);
  await assert.rejects(session.requireOwner(), /login/);
  const prior = cookie;
  await assert.rejects(auth.adminSignOut(), /login/);
  cookie = prior;
  await assert.rejects(realAdmin.requireAdmin(), /login/);
  console.log("Passed independent platform login, owner isolation and revocation");
  console.log("Passed dated sales, reminder deduplication, announcements and admin directory permissions");
  console.log("Passed role restrictions, PIN sessions, waiter calls, private feedback, options, charges and combined settlement");
  console.log("Passed restaurant review isolation, validation, served bill and removal");
  console.log("Passed verification, activation, publication, suspension, expiry, renewal, cancellation and recovery");
  console.log("Passed registration, isolation, validation, concurrent retries, payments, limits and history", database);
}

(async () => {
  await prepare();
  const db = mysql.createPool({ ...options, database, connectionLimit: 5 });
  try { await check(db); } finally { await db.end(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
