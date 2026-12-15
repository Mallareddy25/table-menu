import { readFile, writeFile, rename } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import password from "@inquirer/password";
import argon2 from "argon2";

import { execFileSync } from "node:child_process";

const docker = process.argv[2] === "--docker";
const file = docker ? ".env.docker" : ".env.local";
let identity;
if (docker) {
  const email = process.argv[3]?.trim().toLowerCase();
  if (!email) throw new Error("Supply the verified Docker owner email after --docker.");
  identity = execFileSync("docker", [
    "compose", "--env-file", file, "-f", "compose.yaml", "exec", "-T", "app", "node", "-e",
    `(async () => {
      const e = process.env;
      const db = await require("mysql2/promise").createConnection({
        host:e.DB_HOST,user:e.DB_USER,password:e.DB_PASSWORD,database:e.DB_NAME
      });
      try {
        const email = process.argv[1];
        const [[owner]] = await db.execute(
          "SELECT id,email FROM restaurant_owners JOIN verified_owners ON owner_id=id WHERE email=?", [email]);
        if (owner?.email.toLowerCase() !== email) throw Error("Verified owner not found");
        console.log(require("node:crypto").createHash("sha256").update(owner.id+":"+email).digest("hex"));
      } finally { await db.end(); }
    })()`, "--", email,
  ], { encoding: "utf8" }).trim();
  if (!/^[a-f0-9]{64}$/.test(identity)) throw new Error("Could not identify the Docker owner.");
}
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
let updated = pattern.test(config) ? config.replace(pattern, line) : config + "\n" + line + "\n";
if (docker) {
  const account = "PLATFORM_ADMIN_ACCOUNT=" + identity;
  updated = updated.replace(/^PLATFORM_ADMIN_ACCOUNT=.*$/gm, "") + "\n" + account + "\n";
}
const temp = `${file}.${randomUUID()}`;
await writeFile(temp, updated, { flag: "wx", mode: 0o600 });
await rename(temp, file);
console.log(docker ? "Docker admin saved. Recreate the app container to use it." :
  "Admin password saved. Restart Next.js and open /admin/login.");
