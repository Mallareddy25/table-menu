import { readFile, writeFile, rename } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import password from "@inquirer/password";
import argon2 from "argon2";

const file = ".env.local";
const secret = await password({
  message: "Choose your private admin password (12 or more characters)",
  mask: "*",
  validate: (value) => (value.length >= 12 && !!value.trim()) || "Use at least 12 characters.",
});
const repeat = await password({ message: "Confirm admin password", mask: "*" });
if (secret !== repeat) {
  console.error("Passwords did not match. Nothing changed.");
  process.exit(1);
}

// Protect the dollar signs in Argon2 hashes from Next.js variable expansion.
const encoded = Buffer.from(await argon2.hash(secret)).toString("base64");
const config = await readFile(file, "utf8");
const line = `PLATFORM_ADMIN_HASH_B64=${encoded}`;
const pattern = /^PLATFORM_ADMIN_HASH_B64=.*$/m;
const updated = pattern.test(config) ? config.replace(pattern, line) : config + "\n" + line + "\n";
const temp = `${file}.${randomUUID()}`;
await writeFile(temp, updated, { flag: "wx", mode: 0o600 });
await rename(temp, file);
console.log("Admin password saved. Restart Next.js and open /admin/login.");
