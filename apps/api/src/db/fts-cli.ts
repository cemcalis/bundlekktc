import Database from "better-sqlite3";
import { applyFts } from "./fts";

/** Run after `drizzle-kit push`: adds the FTS5 tables/triggers that drizzle-kit cannot express. */
const path = process.env.ADA_DB_PATH ?? "./data/ada.db";
const db = new Database(path);
applyFts(db);
db.close();
console.log(`FTS ready at ${path}`);
