import "server-only";
import mysql from "mysql2/promise";
import { attachDatabasePool } from "@vercel/functions";

let pool;

export function getDb() {
  if (!pool) {
    const databaseConfig = {
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,

      waitForConnections: true,
      connectionLimit: 5,
      maxIdle: 2,
      idleTimeout: 60000,
      queueLimit: 20,

      ssl:
        process.env.DB_SSL === "true"
          ? {
              rejectUnauthorized: true,
            }
          : undefined,
    };

    pool = mysql.createPool(databaseConfig);

    if (process.env.VERCEL === "1") {
      attachDatabasePool(pool);
    }
  }

  return pool;
}