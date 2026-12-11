import { integer, text } from "drizzle-orm/sqlite-core";

/**
 * Conventions: ids are ULID text (sortable); timestamps are UTC ISO-8601 text ("...Z", always from
 * `new Date().toISOString()` so lexical order == chronological order); booleans are 0/1 integers;
 * JSON columns hold small structured blobs. Schema files must not import workspace packages at
 * runtime (drizzle-kit loads them standalone): `import type` only.
 */
export const pk = () => text("id").primaryKey();
export const iso = (name: string) => text(name);
export const createdAt = () => text("created_at").notNull();
export const updatedAt = () => text("updated_at").notNull();
export const bool = (name: string) => integer(name, { mode: "boolean" });
export const json = <T>(name: string) => text(name, { mode: "json" }).$type<T>();

export const REGION_VALUES = ["kktc", "tr", "world"] as const;
export const CATEGORY_VALUES = [
  "gundem",
  "siyaset",
  "ekonomi",
  "spor",
  "teknoloji",
  "yasam",
  "magazin",
  "dunya",
] as const;
export const SENSITIVE_VALUES = [
  "graphic",
  "sexual",
  "minor",
  "self-harm",
  "obituary",
  "crime-private",
  "crime-public",
  "health",
  "security",
  "disaster",
  "election",
  "identity",
] as const;
