import { readFileSync, readdirSync } from "node:fs";
import { parseEnv } from "node:util";
import mysql from "mysql2/promise";

// Use the separate connection file, never the local app's MySQL credentials.
async function check() {
  const env = parseEnv(readFileSync(".env.tidb", "utf8"));
  const { DB_HOST: host, DB_USER: user, DB_PASSWORD: password, DB_NAME: database } = env;
  const port = Number(env.DB_PORT);
  if (!host || !user || !password || !database) {
    console.error("Missing connection details in .env.tidb");
    process.exitCode = 1;
    return;
  }
  if (!/^[a-z0-9.-]+\.tidbcloud\.com$/i.test(host) ||
      !Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("Check the TiDB Cloud hostname and port.");
    process.exitCode = 1;
    return;
  }
  const db = await mysql.createConnection({
    host, port, user, password, connectTimeout: 10000,
    ssl: { rejectUnauthorized: true, verifyIdentity: true },
  });
  try {
    await db.query("SELECT TIDB_VERSION()");
    const [schemas] = await db.execute(
      "SELECT 1 FROM information_schema.schemata WHERE schema_name=?", [database]);
    if (!schemas.length) {
      console.log("TiDB connected. Target database absent or inaccessible.");
      return;
    }
    const [tables] = await db.execute(
      "SELECT table_name AS name FROM information_schema.tables WHERE table_schema=?", [database]);
    const files = ["schema.sql", ...readdirSync("database").filter(file => /^\d+.*\.sql$/.test(file))];
    const sql = files.map(file => readFileSync("database/" + file, "utf8")).join("\n");
    const core = [...sql.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(\w+)/gi)].map(match => match[1]);
    console.log("TiDB connected. Total tables:", tables.length);
    console.log("Missing app tables:", core.filter(name => !tables.some(t => t.name === name)));
  } finally {
    await db.end();
  }
}

check().catch(error => {
  console.error("TiDB check failed:", error.code || "connection error");
  process.exitCode = 1;
});
