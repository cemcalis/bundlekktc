import { defineConfig } from "tsup";

// Entries: the server plus every module plugin (loaded at runtime by @fastify/autoload from dist/modules).
export default defineConfig({
  entry: ["src/server.ts", "src/modules/*/index.ts"],
  format: ["esm"],
  target: "node24",
  platform: "node",
  clean: true,
  splitting: true,
  sourcemap: true,
  // @ada/shared is source-only: bundle it. Third-party deps stay external (better-sqlite3 is native).
  noExternal: [/^@ada\//],
  external: ["better-sqlite3"],
});
