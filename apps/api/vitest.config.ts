import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts", "src/**/*.test.ts"],
    // Let vite handle autoload's dynamic import() so TypeScript modules load under test.
    server: { deps: { inline: ["@fastify/autoload"] } },
  },
});
