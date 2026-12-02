/** @type {import('next').NextConfig} */
const nextConfig = {
  // The key-leak test builds into its own folder so it never disturbs a dev or production build.
  distDir: process.env.SEANCE_DIST_DIR || ".next",
  // Native or local-only modules are loaded at run time, never bundled.
  serverExternalPackages: ["better-sqlite3", "ollama", "@google/genai"],
  // The sample vaults and seed data are read as real files, so a serverless build must ship them.
  outputFileTracingIncludes: { "/api/**/*": ["./vaults/**/*", "./data/**/*"] },
};
export default nextConfig;
