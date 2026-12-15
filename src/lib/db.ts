import mysql, { type Pool } from "mysql2/promise";

const globalForDb = globalThis as typeof globalThis & {
  tableMenuPool?: Pool;
};

export const db =
  globalForDb.tableMenuPool ??
  mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    connectionLimit: 5,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.tableMenuPool = db;
}