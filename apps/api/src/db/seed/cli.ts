import { createDb } from "../index";
import { initSchema } from "../push";
import { seedDemoLarge } from "./index";

/** `pnpm --filter @ada/api seed:demo`: schema + ~150 demo stories on ADA_DB_PATH (skips a non-empty db). */
const path = process.env.ADA_DB_PATH ?? "./data/ada.db";
const handle = createDb(path);
const exists = handle.sqlite.prepare("SELECT name FROM sqlite_master WHERE name = 'articles'").get();
if (!exists) await initSchema(handle.sqlite);
const n = (handle.sqlite.prepare("SELECT count(*) AS n FROM stories").get() as { n: number }).n;
if (n > 0) console.log(`seed skipped: ${n} stories already present in ${path}`);
else console.log(`seeded ${path}:`, seedDemoLarge(handle));
handle.close();
