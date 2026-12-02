import { defineConfig } from "vitest/config";

/** The bundle scan builds the app, so it has its own config and is not part of `npm test`. Run it with `npm run test:leak`. */
export default defineConfig({
  test: {
    include: ["tests-leak/**/*.leak.test.ts"],
    environment: "node",
    testTimeout: 280_000,
    hookTimeout: 280_000,
  },
});
