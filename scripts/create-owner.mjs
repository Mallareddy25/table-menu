import mysql from "mysql2/promise";
import argon2 from "argon2";
import password from "@inquirer/password";

const email = "owner@tiffin.test";
const restaurantSlug = "tiffin-house";

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

try {
  const secret = await password({
    message: "Choose a password for the Tiffin House owner:",
    mask: "*",
    validate: (value) =>
      value.length >= 12 || "Use at least 12 characters.",
  });

  const confirmation = await password({
    message: "Enter the same password again:",
    mask: "*",
  });

  if (secret !== confirmation) {
    throw new Error("The passwords didn’t match. Run the script again.");
  }

  const passwordHash = await argon2.hash(secret);

  const [result] = await db.execute(
    `INSERT INTO restaurant_owners (restaurant_id, email, password_hash)
     SELECT id, ?, ? FROM restaurants WHERE slug = ?`,
    [email, passwordHash, restaurantSlug],
  );

  if (result.affectedRows !== 1) {
    throw new Error("Couldn’t find Tiffin House in the restaurants table.");
  }

  console.log(`Owner created: ${email} → Tiffin House`);
} catch (error) {
  if (error.code === "ER_DUP_ENTRY") {
    console.error("An owner with this email already exists.");
  } else {
    console.error(error.message);
  }
  process.exitCode = 1;
} finally {
  await db.end();
}