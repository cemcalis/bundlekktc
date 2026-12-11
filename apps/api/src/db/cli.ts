import { createDb } from "./index";
import { initSchema } from "./push";
import { seedDemo } from "./seed";

/** `pnpm seed:demo` / `db:init`: creates the schema + FTS on ADA_DB_PATH and (with --seed) demo data. */
const path = process.env.ADA_DB_PATH ?? "./data/ada.db";
const handle = createDb(path);
const exists = handle.sqlite.prepare("SELECT name FROM sqlite_master WHERE name = 'articles'").get();
if (!exists) await initSchema(handle.sqlite);
if (process.argv.includes("--seed")) {
  const count = (handle.sqlite.prepare("SELECT count(*) AS n FROM stories").get() as { n: number }).n;
  if (count > 0) console.log(`seed skipped: ${count} stories already present in ${path}`);
  else console.log(`seeded ${path}:`, seedDemo(handle));
} else console.log(`schema ready at ${path}`);
handle.close();
