import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema/*.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.ADA_DB_PATH ?? "./data/ada.db" },
  // FTS5 virtual tables and their shadow tables are managed by src/db/fts.ts, not by drizzle-kit.
  tablesFilter: ["!articles_fts*", "!stories_fts*"],
});
