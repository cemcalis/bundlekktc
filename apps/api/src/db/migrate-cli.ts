import { migrateDb } from "./bootstrap";
import { createDb } from "./index";

/** `pnpm --filter @ada/api db:migrate`: applies SQL migrations + FTS to ADA_DB_PATH (same as server boot). */
const handle = createDb(process.env.ADA_DB_PATH ?? "./data/ada.db");
const { adopted } = migrateDb(handle);
console.log(
  adopted ? "existing push-created schema adopted; FTS applied" : "migrations applied; FTS applied",
);
handle.close();
