// Barrel for Drizzle table definitions. Each module adds `export * from "./<name>"` here
// (and its own file in this directory, which drizzle.config.ts globs).
// Owned by the architect: core tables below. FTS5 virtual tables live in ../fts.ts (raw SQL).
export * from "./admin";
export * from "./ai";
export * from "./analytics";
export * from "./articles";
export * from "./moderation";
export * from "./profile";
export * from "./services";
export * from "./social";
export * from "./sources";
export * from "./stories";
