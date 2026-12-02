import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["core/**/*.test.ts", "scripts/**/*.test.ts", "server/**/*.test.ts", "bot/**/*.test.ts"],
    environment: "node",
  },
});
