import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  esbuild: { jsx: "automatic" },
  resolve: { alias: { "@": path.resolve(__dirname) } },
  test: {
    include: ["core/**/*.test.ts", "scripts/**/*.test.ts", "server/**/*.test.ts", "bot/**/*.test.ts", "lib/**/*.test.{ts,tsx}", "components/**/*.test.{ts,tsx}"],
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
  },
});
