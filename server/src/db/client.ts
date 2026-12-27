import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../config/env.js";
import * as schema from "./schema.js";

const ssl =
  env.DATABASE_SSL === "true" ? true : env.DATABASE_SSL === "no-verify" ? { rejectUnauthorized: false } : undefined;

export const pool = new Pool({ connectionString: env.DATABASE_URL, ssl, max: 10 });
export const db = drizzle(pool, { schema });

export type DB = typeof db;
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** Either the root client or a transaction handle. */
export type Executor = DB | Tx;
