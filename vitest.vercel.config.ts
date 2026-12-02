import { defineConfig } from "vitest/config";

/** Builds and starts the app as Vercel would run it. Not part of `npm test`; run it with `npm run test:vercel`. */
export default defineConfig({
  test: {
    include: ["tests-vercel/**/*.test.ts"],
    environment: "node",
    testTimeout: 280_000,
    hookTimeout: 280_000,
  },
});
